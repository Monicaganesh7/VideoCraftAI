import { z } from 'zod';

export const normalizedEmail = z.string().email('Enter a valid email address.').max(254, 'Use 254 characters or fewer.')
  .refine(email => email === email.trim().toLowerCase());
const email = z.string().transform(value => value.trim().toLowerCase()).pipe(normalizedEmail);
const password = z.string().min(1, 'Enter your password.').max(128, 'Use 128 characters or fewer.');

export const signInSchema = z.object({ email, password }).strict();
export const signUpSchema = z.object({
  email,
  password: password.refine(value => [...value].length >= 12, 'Use at least 12 characters.'),
  name: z.string().trim().refine(value => [...value].length >= 1 && [...value].length <= 100, 'Enter a name of 1 to 100 characters.'),
  invitation: z.string().min(1, 'Enter your invitation code.').max(128, 'Use the code from your invitation.')
}).strict();
