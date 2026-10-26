// zod/mini, like prefs.ts: the web bundle loads these, so they must stay small. The server
// validates the same rules again with the full API schemas in ./api (which also feed OpenAPI).
import * as z from 'zod/mini';

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
export const DISPLAY_NAME_MAX = 60;

const email = z.string().check(z.trim(), z.toLowerCase(), z.email(), z.maxLength(254));
const newPassword = z.string().check(z.minLength(PASSWORD_MIN), z.maxLength(PASSWORD_MAX));

export const loginForm = z.object({
  email,
  password: z.string().check(z.minLength(1), z.maxLength(PASSWORD_MAX)),
});
export const signupForm = z.object({
  email,
  password: newPassword,
  displayName: z.optional(z.string().check(z.trim(), z.maxLength(DISPLAY_NAME_MAX))),
});
export const forgotForm = z.object({ email });
export const resetForm = z.object({
  token: z.string().check(z.minLength(20), z.maxLength(200)),
  password: newPassword,
});
