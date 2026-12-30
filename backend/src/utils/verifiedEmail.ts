import { User } from '../models/User';

/** Accounts from before this keep working as they did, confirmed or not. */
const REQUIRED_SINCE = new Date('2026-12-31T00:00:00Z');

export const mustVerifyEmail = (user: { isEmailVerified?: boolean; createdAt?: Date }): boolean =>
  !user.isEmailVerified && !!user.createdAt && user.createdAt >= REQUIRED_SINCE;

/** The app has its own text for the code; app versions without it show this one. */
export const EMAIL_UNVERIFIED = {
  error: 'Please confirm your email first. Log out, then use "Forgot password" to get a code.',
  code: 'EMAIL_UNVERIFIED',
};

export const needsVerifiedEmail = async (userId: string): Promise<boolean> => {
  const user = await User.findById(userId).select('isEmailVerified createdAt').lean();
  return !!user && mustVerifyEmail(user);
};
