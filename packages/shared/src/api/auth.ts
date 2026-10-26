import { z } from 'zod';
import { DISPLAY_NAME_MAX, PASSWORD_MAX, PASSWORD_MIN } from '../forms';
import { timestampSchema } from './common';

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

/** NIST 800-63B style: length over composition rules. */
export const passwordSchema = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);

export const signupBody = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(DISPLAY_NAME_MAX).optional(),
});
export const loginBody = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export const tokenBody = z.object({ token: z.string().min(20).max(200) });
export const forgotBody = z.object({ email: emailSchema });
export const resetBody = z.object({ token: z.string().min(20).max(200), password: passwordSchema });

export const meSchema = z
  .object({
    id: z.uuid(),
    email: z.string(),
    displayName: z.string().nullable(),
    emailVerified: z.boolean(),
    role: z.enum(['user', 'admin']),
    createdAt: timestampSchema,
  })
  .meta({ id: 'Me' });

export type SignupBody = z.input<typeof signupBody>;
export type LoginBody = z.input<typeof loginBody>;
export type Me = z.infer<typeof meSchema>;
