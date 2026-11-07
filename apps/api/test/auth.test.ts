import { describe, expect, it } from 'vitest';
import {
  Client,
  ORIGIN,
  PASSWORD,
  setupApp,
  signedInClient,
  tokenFrom,
  uniqueEmail,
} from './helpers';

const { app, mailer } = await setupApp();

describe('signup, verify, login, logout', () => {
  it('signs up, emails a single-use verification link, and logs in', async () => {
    const email = uniqueEmail('Mixed.Case');
    const c = new Client(app);
    const signup = await c.post('/auth/signup', { email, password: PASSWORD, displayName: 'Asha' });
    expect(signup.statusCode).toBe(202);
    expect(signup.json()).toEqual({ status: 'accepted' });
    expect(c.cookie).toBeNull(); // signup never starts a session

    const login = await c.post('/auth/login', { email: email.toUpperCase(), password: PASSWORD });
    expect(login.statusCode).toBe(200);
    expect(login.json()).toMatchObject({
      email: email.toLowerCase(),
      displayName: 'Asha',
      emailVerified: false,
    });

    const sessionCookie = login.cookies.find((k) => k.name === 'pc_session')!;
    expect(sessionCookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });

    const token = tokenFrom(mailer.last(email.toLowerCase())!.text);
    expect((await c.post('/auth/verify-email', { token })).statusCode).toBe(204);
    expect((await c.get('/me')).json().emailVerified).toBe(true);
    const again = await c.post('/auth/verify-email', { token });
    expect(again.statusCode).toBe(400);
    expect(again.json().error.code).toBe('INVALID_TOKEN');

    expect((await c.post('/auth/logout')).statusCode).toBe(204);
    expect((await c.get('/me')).statusCode).toBe(401);
  });

  it('does not reveal whether an email is registered', async () => {
    const email = uniqueEmail();
    await signedInClient(app, email);
    const dup = await new Client(app).post('/auth/signup', {
      email: email.toUpperCase(),
      password: 'another long password',
    });
    expect(dup.statusCode).toBe(202);
    expect(mailer.last(email)!.subject).toBe('You already have a PocketCode account');

    const wrong = await new Client(app).post('/auth/login', {
      email,
      password: 'not the password',
    });
    const unknown = await new Client(app).post('/auth/login', {
      email: uniqueEmail('nobody'),
      password: 'not the password',
    });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json()).toEqual(unknown.json());
  });

  it('locks an account after 10 failed logins', async () => {
    const email = uniqueEmail();
    await signedInClient(app, email);
    for (let i = 0; i < 10; i++) {
      // Spread across "IPs" so only the per-account limiter can trigger.
      const c = new Client(app);
      c.headers['x-forwarded-for'] = `10.0.0.${i}`;
      expect((await c.post('/auth/login', { email, password: 'wrong password' })).statusCode).toBe(
        401,
      );
    }
    const locked = await new Client(app).post('/auth/login', { email, password: PASSWORD });
    expect(locked.statusCode).toBe(429);
    expect(locked.json().error.code).toBe('RATE_LIMITED');
  });

  it('rejects weak passwords and bad emails with field details', async () => {
    const res = await new Client(app).post('/auth/signup', {
      email: 'not-an-email',
      password: 'short',
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
      '/email',
      '/password',
    ]);
  });
});

describe('password reset', () => {
  it('always answers 202, resets with a single-use token, and revokes every session', async () => {
    const email = uniqueEmail();
    const phone = await signedInClient(app, email);
    const laptop = new Client(app);
    await laptop.post('/auth/login', { email, password: PASSWORD });

    const before = mailer.outbox.length;
    expect(
      (await new Client(app).post('/auth/password/forgot', { email: uniqueEmail('ghost') }))
        .statusCode,
    ).toBe(202);
    expect(mailer.outbox.length).toBe(before);

    expect((await new Client(app).post('/auth/password/forgot', { email })).statusCode).toBe(202);
    const token = tokenFrom(mailer.last(email)!.text);
    const reset = await new Client(app).post('/auth/password/reset', {
      token,
      password: 'a brand new passphrase',
    });
    expect(reset.statusCode).toBe(204);

    expect((await phone.get('/me')).statusCode).toBe(401);
    expect((await laptop.get('/me')).statusCode).toBe(401);
    expect(
      (await new Client(app).post('/auth/login', { email, password: PASSWORD })).statusCode,
    ).toBe(401);
    expect(
      (await new Client(app).post('/auth/login', { email, password: 'a brand new passphrase' }))
        .statusCode,
    ).toBe(200);
    const reuse = await new Client(app).post('/auth/password/reset', {
      token,
      password: 'yet another passphrase',
    });
    expect(reuse.json().error.code).toBe('INVALID_TOKEN');
  });
});

describe('CSRF and request hygiene', () => {
  const login = (headers: Record<string, string>, payload: string) =>
    app.inject({ method: 'POST', url: '/api/v1/auth/login', headers, payload });

  it('rejects mutations without a same-site Origin', async () => {
    const body = JSON.stringify({ email: 'a@b.co', password: 'x' });
    for (const headers of [
      { 'content-type': 'application/json' },
      { 'content-type': 'application/json', origin: 'https://evil.example' },
    ]) {
      const res = await login(headers, body);
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('CSRF_REJECTED');
    }
  });

  it('accepts JSON only (form posts and text/plain are refused)', async () => {
    for (const type of [
      'application/x-www-form-urlencoded',
      'text/plain',
      'multipart/form-data; boundary=x',
    ]) {
      const res = await login({ 'content-type': type, origin: ORIGIN }, 'email=a@b.co');
      expect(res.statusCode).toBe(415);
      expect(res.json().error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    }
  });

  it('lets safe GETs through without an Origin', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/languages' });
    expect(res.statusCode).toBe(200);
  });

  it('rate-limits sign-ups per IP', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) {
      const c = new Client(app);
      c.headers['x-forwarded-for'] = '192.0.2.77';
      codes.push(
        (await c.post('/auth/signup', { email: uniqueEmail('rl'), password: PASSWORD })).statusCode,
      );
    }
    expect(codes.slice(0, 5)).toEqual([202, 202, 202, 202, 202]);
    expect(codes.at(-1)).toBe(429);
  });

  it('answers unknown routes with the standard error shape', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  });
});

describe('mail outage', () => {
  it('signup and forgot-password still answer 202 when mail cannot be sent', async () => {
    const send = mailer.send;
    mailer.send = async () => {
      throw new Error('mail provider down');
    };
    try {
      const c = new Client(app);
      const email = uniqueEmail('maildown');
      expect((await c.post('/auth/signup', { email, password: PASSWORD })).statusCode).toBe(202);
      // Existing email: same answer (no enumeration through errors).
      expect((await c.post('/auth/signup', { email, password: PASSWORD })).statusCode).toBe(202);
      expect((await c.post('/auth/password/forgot', { email })).statusCode).toBe(202);
      // The account exists; the user can sign in and ask for mail again later.
      expect((await c.post('/auth/login', { email, password: PASSWORD })).statusCode).toBe(200);
    } finally {
      mailer.send = send;
    }
  });
});
