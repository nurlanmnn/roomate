import { z } from 'zod';
import mongoose from 'mongoose';

const collapseWhitespace = (value: string) => value.replace(/\s+/g, ' ').trim();

export const objectIdSchema = z
  .string()
  .trim()
  .refine((value) => mongoose.Types.ObjectId.isValid(value), {
    message: 'Invalid identifier',
  });

export const otpSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'OTP must be a 6-digit code');

export const emailSchema = z.string().email().transform((value) => value.trim().toLowerCase());

/** A password being chosen. Spaces are allowed in it, but not on their own. Never used to check an existing one. */
export const newPasswordSchema = z.string().min(8).refine((value) => value.trim().length > 0, {
  message: 'Password cannot be only spaces',
});

export const trimmedString = (min = 1, max = 500) =>
  z.string().transform(collapseWhitespace).pipe(z.string().min(min).max(max));

export const optionalTrimmedString = (max = 500) =>
  z
    .string()
    .transform(collapseWhitespace)
    .pipe(z.string().max(max))
    .optional();

export const optionalMultilineString = (max: number) =>
  z.string()
    .transform((value) => value.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ')
      .split('\n').map((line) => line.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim())
    .pipe(z.string().max(max))
    .optional();

// Far-off dates overflow date maths later on, which would break the screen for the whole household.
export const isoDateSchema = z.coerce.date()
  .min(new Date('1900-01-01T00:00:00Z'))
  .max(new Date('2200-01-01T00:00:00Z'));

const MAX_AMOUNT = 1e9;

/** A typed-in amount; blank, unreadable or impossible ones count as not given. */
export const typedAmount = (value: string, parse: (text: string) => number): number | undefined => {
  const amount = parse(value);
  return amount > 0 && amount <= MAX_AMOUNT ? amount : undefined;
};

export const positiveAmount = z.number().positive().max(MAX_AMOUNT);

export const booleanQuerySchema = z.union([z.boolean(), z.enum(['true', 'false'])]).transform((value) => {
  if (typeof value === 'boolean') return value;
  return value === 'true';
});
