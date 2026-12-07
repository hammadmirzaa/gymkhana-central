import { z } from 'zod';

const email = z.string().trim().min(1, 'Email is required').max(120, 'Email is too long').email('Enter a valid email address, like name@club.com');
const password = z.string().min(6, 'Use at least 6 characters').max(72, 'Use 72 characters or fewer');

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});

export const userSchema = z.object({
  name: z.string().trim().min(2, 'Enter the full name (at least 2 letters)').max(100, 'Name is too long'),
  email,
  roleId: z.coerce.number({ error: 'Choose a role' }).int().positive('Choose a role'),
  password: z.string().optional(),
});
export const newUserSchema = userSchema.extend({ password });

export const roleSchema = z.object({
  roleName: z.string().trim().min(2, 'Role name must be at least 2 characters').max(60, 'Role name is too long'),
});

export const rightSchema = z.object({
  rightName: z.string().trim().min(2, 'Enter a name (at least 2 characters)').max(80, 'Name is too long'),
  rightIdentifier: z.string().trim().min(2, 'Enter an identifier').max(60, 'Identifier is too long')
    .regex(/^[A-Za-z0-9_]+$/, 'Use letters, numbers and underscores only (for example: DAILY_REPORT)'),
  description: z.string().trim().max(200, 'Description is too long').optional(),
});

export const resetPasswordSchema = z.object({ newPassword: password });

export const changePasswordSchema = z
  .object({ oldPassword: z.string().min(1, 'Enter your current password'), newPassword: password, confirm: z.string().min(1, 'Type the new password again') })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'The two passwords do not match' })
  .refine((v) => v.newPassword !== v.oldPassword, { path: ['newPassword'], message: 'Choose a password different from the current one' });

export const billPeriodSchema = z.object({
  billingMonth: z.coerce.number().int().min(1, 'Choose a month').max(12, 'Choose a month'),
  billingYear: z.coerce.number().int().min(2000, 'Enter a valid year').max(2100, 'Enter a valid year'),
  memberType: z.string().trim().min(1, 'Choose a member type'),
});

