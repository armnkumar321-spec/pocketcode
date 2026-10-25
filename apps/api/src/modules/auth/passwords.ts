import { createHash } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

/** OWASP 2024 Argon2id minimum: m=19 MiB, t=2, p=1. The library's default algorithm is Argon2id. */
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string): Promise<string> => hash(password, OPTIONS);

// Verifying against this when the account doesn't exist keeps login timing uniform.
const dummyHash = hashPassword('pocketcode-timing-equaliser');

export async function verifyPassword(
  passwordHash: string | null,
  password: string,
): Promise<boolean> {
  if (!passwordHash) {
    await verify(await dummyHash, password).catch(() => false);
    return false;
  }
  return verify(passwordHash, password).catch(() => false);
}

/**
 * Have I Been Pwned k-anonymity range query (Blueprint §16): only the first 5 hex chars of the
 * SHA-1 leave the server. Fails open: an outage must not block sign-ups.
 */
export async function isBreachedPassword(password: string, timeoutMs = 2000): Promise<boolean> {
  const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${sha1.slice(0, 5)}`, {
      headers: { 'add-padding': 'true' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return false;
    const suffix = sha1.slice(5);
    return (await res.text()).split('\n').some((line) => {
      const [s, count] = line.trim().split(':');
      return s === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  }
}
