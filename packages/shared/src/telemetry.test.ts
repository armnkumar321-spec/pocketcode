import { describe, expect, it } from 'vitest';
import { redactErrorText, scrubBreadcrumb, scrubEvent, stripQuery } from './telemetry';

describe('error report scrubbing', () => {
  it('keeps the stack and route but drops the user, bodies, headers, cookies and queries', () => {
    const event = scrubEvent({
      message: 'x'.repeat(2000),
      user: { id: 'u1', email: 'a@b.c', ip_address: '1.2.3.4' },
      extra: { source: 'int main(){}' },
      request: {
        url: 'https://app.example/verify?token=secret',
        method: 'POST',
        data: '{"files":[{"content":"secret code"}]}',
        headers: { cookie: 'pc_session=abc' },
        cookies: { pc_session: 'abc' },
        query_string: 'token=secret',
      },
      exception: { values: [{ type: 'Error', value: 'boom '.repeat(300), stacktrace: {} }] },
      contexts: { os: { name: 'Android' }, response: { body: 'stdout' }, state: { code: 'x' } },
      breadcrumbs: [
        { category: 'console', message: 'program printed 42' },
        {
          category: 'fetch',
          data: { method: 'POST', url: '/api/v1/problems?q=sum', status_code: 500, body: 'x' },
        },
        { category: 'navigation', data: { from: '/reset?token=t', to: '/' } },
      ],
    });
    expect(event.user).toBeUndefined();
    expect(event.extra).toBeUndefined();
    expect(event.request).toEqual({ url: 'https://app.example/verify', method: 'POST' });
    expect(event.message!.length).toBeLessThanOrEqual(501);
    expect(event.exception!.values![0]!.value!.length).toBeLessThanOrEqual(501);
    expect(event.exception!.values![0]!.stacktrace).toEqual({});
    expect(event.contexts).toEqual({ os: { name: 'Android' } });
    expect(event.breadcrumbs).toEqual([
      { category: 'fetch', data: { method: 'POST', url: '/api/v1/problems', status_code: 500 } },
      { category: 'navigation', data: { from: '/reset', to: '/' } },
    ]);
    expect(JSON.stringify(event)).not.toMatch(
      /secret|pc_session|a@b\.c|1\.2\.3\.4|program printed/,
    );
  });

  it('drops console breadcrumbs and strips queries and fragments', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'hi' })).toBeNull();
    expect(stripQuery('/a/b?c=d#e')).toBe('/a/b');
    expect(stripQuery('/a#frag')).toBe('/a');
    expect(stripQuery('/plain')).toBe('/plain');
  });

  it('drops Drizzle query params from messages and stacks, keeping the SQL', () => {
    const msg =
      'Failed query: insert into "files" ("content") values ($1)\nparams: int main(){secret}\n,x';
    expect(redactErrorText(msg)).toBe(
      'Failed query: insert into "files" ("content") values ($1)\nparams: [redacted]',
    );
    const stack = `Error: ${msg}\n    at query (file.js:1:1)\n    at run (file.js:2:2)`;
    expect(redactErrorText(stack)).toBe(
      'Error: Failed query: insert into "files" ("content") values ($1)\nparams: [redacted]\n    at query (file.js:1:1)\n    at run (file.js:2:2)',
    );
    expect(redactErrorText('plain message')).toBe('plain message');
    const event = scrubEvent({ exception: { values: [{ value: msg }] } });
    expect(JSON.stringify(event)).not.toContain('secret');
  });
});
