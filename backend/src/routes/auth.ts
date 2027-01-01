import express, { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { z } from 'zod';
import { User, DEFAULT_NOTIFICATION_PREFERENCES } from '../models/User';
import { EmailVerificationToken } from '../models/EmailVerificationToken';
import { Household } from '../models/Household';
import { notificationService } from '../services/notificationService';
import { authMiddleware, invalidateSessionCache } from '../middleware/auth';
import { sendVerificationEmail, sendEmailChangeVerificationEmail, sendEmailChangedNotice, sendPasswordResetEmail } from '../config/mail';
import mongoose from 'mongoose';
import { emailSchema, newPasswordSchema, optionalTrimmedString, otpSchema, trimmedString } from '../utils/validation';
import { createSessionToken, endSessionUpdate, isSessionRevoked, sessionRevocationTime } from '../utils/sessions';
import { parseImageDataUrl } from '../utils/mediaLinks';
import { backfillAvatarVersion } from '../utils/avatarBackfill';
import { runInBackground } from '../utils/background';
import { pushLanguage, pushTimeZone } from '../utils/pushText';
import { safeError } from '../utils/safeError';
import { emailLimits, loginLimits, passwordCheckLimits, rememberNetwork, takeQuota } from '../utils/quota';
import { mustVerifyEmail } from '../utils/verifiedEmail';
import { loginRateLimiter, otpRateLimiter, signupRateLimiter } from '../middleware/security';

const router = express.Router();
const OTP_EXPIRY_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;

const generateOtp = (): string => crypto.randomInt(100000, 1000000).toString();

const hashOtp = (otp: string): string => crypto.createHash('sha256').update(otp).digest('hex');

const createExpiresAt = (): Date => {
  const expiresAt = new Date();
  expiresAt.setMinutes(expiresAt.getMinutes() + OTP_EXPIRY_MINUTES);
  return expiresAt;
};

const buildOtpToken = (data: {
  userId: mongoose.Types.ObjectId;
  otp: string;
  newEmail?: string;
  passwordReset?: boolean;
}) =>
  new EmailVerificationToken({
    userId: data.userId,
    otpHash: hashOtp(data.otp),
    newEmail: data.newEmail,
    passwordReset: data.passwordReset,
    expiresAt: createExpiresAt(),
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
  });

const matchesOtp = (token: { otpHash?: string; otp?: string }, otp: string): boolean =>
  token.otpHash === hashOtp(otp) || token.otp === otp;

/**
 * Counts the attempt in the database before comparing, so guesses sent at the same moment each
 * use one up. The code is deleted once the attempts run out.
 */
const checkOtp = async (
  token: InstanceType<typeof EmailVerificationToken>,
  otp: string
): Promise<'ok' | 'retry' | 'locked'> => {
  const counted = await EmailVerificationToken.findOneAndUpdate(
    { _id: token._id, attempts: { $lt: token.maxAttempts } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!counted) return 'locked';
  if (matchesOtp(counted, otp)) {
    // Used up here, so the same code sent twice at once only works once.
    return (await EmailVerificationToken.findOneAndDelete({ _id: token._id })) ? 'ok' : 'locked';
  }
  if (counted.attempts < counted.maxAttempts) return 'retry';
  await EmailVerificationToken.deleteOne({ _id: token._id });
  return 'locked';
};

// bcrypt ignores everything past 72 bytes, so a longer password would only be partly checked.
const passwordTooLong = (password: string): boolean => Buffer.byteLength(password) > 72;
const PASSWORD_TOO_LONG = { error: 'Password is too long. Use 72 characters or fewer.' };

const TOO_MANY = { error: 'Too many attempts. Please try again later.' };

const signupSchema = z.object({
  name: trimmedString(1, 80),
  email: emailSchema,
  password: newPasswordSchema,
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

const resendVerificationSchema = z.object({
  email: emailSchema,
});

const verifyOtpSchema = z.object({
  email: emailSchema,
  otp: otpSchema,
});

const updateProfileSchema = z.object({
  name: trimmedString(1, 80).optional(),
  avatarUrl: z.union([z.string().trim().max(1000000), z.null()]).optional(), // Accept data URLs (base64 images can be large) or explicit removal
});

const requestEmailChangeSchema = z.object({
  newEmail: emailSchema,
  /** Missing from builds up to 36. Make it required once those are no longer in use. */
  password: z.string().min(1).optional(),
});

const confirmEmailChangeSchema = z.object({
  newEmail: emailSchema,
  otp: otpSchema,
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: newPasswordSchema,
  signOutOthers: z.boolean().optional(),
});

const deleteAccountSchema = z.object({
  password: z.string().min(1),
});

const forgotPasswordSchema = z.object({
  email: emailSchema,
});

const resetPasswordSchema = z.object({
  email: emailSchema,
  otp: otpSchema,
  newPassword: newPasswordSchema,
});

// POST /auth/signup
router.post('/signup', signupRateLimiter, async (req: Request, res: Response) => {
  try {
    const { name, email, password } = signupSchema.parse(req.body);
    if (passwordTooLong(password)) return res.status(400).json(PASSWORD_TOO_LONG);

    // Check if email already exists
    const existingUser = await User.findOne({ email }).select('-avatarUrl -pushDevices');
    if (existingUser) {
      return res.status(400).json({ error: 'An account with this email already exists' });
    }

    if (!(await takeQuota(await emailLimits('signup', email, req.ip))).ok) return res.status(429).json(TOO_MANY);

    // Hash password
    const passwordHash = await bcrypt.hash(password, 10);

    // Create user
    const user = new User({
      name,
      email,
      passwordHash,
      isEmailVerified: false,
    });
    await user.save();

    // Generate 6-digit OTP
    const otp = generateOtp();
    const verificationToken = buildOtpToken({
      userId: user._id,
      otp,
    });
    await verificationToken.save();

    // Send verification email
    try {
      await sendVerificationEmail(user.email, user.name, otp);
    } catch (emailError) {
      console.error('Failed to send verification email:', safeError(emailError));
      // Continue anyway - user can request resend
    }

    // Return user (no password)
    res.status(201).json({
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        isEmailVerified: user.isEmailVerified,
        avatarVersion: user.avatarVersion,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Signup error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/login
router.post('/login', loginRateLimiter, async (req: Request, res: Response) => {
  try {
    const { email, password } = loginSchema.parse(req.body);

    // Counted before the password is checked, so guesses sent at the same moment each use one up.
    const attempt = await takeQuota(await loginLimits(email, req.ip));
    if (!attempt.ok) return res.status(429).json(TOO_MANY);

    // Find user
    const user = await User.findOne({ email }).select('-avatarUrl -pushDevices');
    if (!user) {
      console.warn('[auth/login] invalid credentials');
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Check password
    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) {
      console.warn('[auth/login] invalid credentials');
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // The password may have been reset while this one was being checked.
    if (!(await User.exists({ _id: user._id, passwordHash: user.passwordHash }))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    await Promise.all([attempt.refund(), rememberNetwork(email, req.ip)]);

    // Generate JWT
    const token = createSessionToken(user._id.toString(), user.sessionsValidAfter);

    res.json({
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        isEmailVerified: user.isEmailVerified,
        mustVerifyEmail: mustVerifyEmail(user),
        avatarVersion: user.avatarVersion,
        notificationPreferences:
          user.notificationPreferences || { ...DEFAULT_NOTIFICATION_PREFERENCES },
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Login error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /auth/me
router.get('/me', authMiddleware, async (req: Request, res: Response) => {
  try {
    const user = await User.findById(req.user!.userId)
      .select('+endedSessions -avatarUrl -passwordHash -pushDevices').lean();
    // Re-check against the fresh document: the middleware's answer can be a minute
    // old, and a session that was just revoked must never be able to renew itself.
    if (!user || isSessionRevoked({ issuedAt: req.user!.tokenIssuedAt, sid: req.user!.sessionId }, user)) {
      return res.status(401).json({ error: 'Invalid or expired token', code: 'SESSION_INVALID' });
    }
    if (!user.avatarVersion) {
      // Legacy images become available on a subsequent fetch without loading a blob here.
      runInBackground(backfillAvatarVersion(req.user!.userId), 'Avatar backfill');
    }
    const { sessionsValidAfter, endedSessions: _endedSessions, ...profile } = user;
    const userObj = {
      ...profile,
      notificationPreferences: user.notificationPreferences || { ...DEFAULT_NOTIFICATION_PREFERENCES },
    };
    if (Math.floor(Date.now() / 1000) - req.user!.tokenIssuedAt > 86400) {
      res.set('X-Renewed-Token', createSessionToken(req.user!.userId, sessionsValidAfter, req.user!.sessionId));
    }
    res.json(userObj);
  } catch (error) {
    console.error('Get me error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /auth/me/notification-preferences — partial update of the four toggles
const notificationPreferencesSchema = z
  .object({
    enabled: z.boolean().optional(),
    expenses: z.boolean().optional(),
    calendar: z.boolean().optional(),
    debts: z.boolean().optional(),
    household: z.boolean().optional(),
  })
  .strict();

router.patch(
  '/me/notification-preferences',
  authMiddleware,
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const updates = notificationPreferencesSchema.parse(req.body);
      const user = await User.findById(userId).select('-avatarUrl -pushDevices');
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const current = user.notificationPreferences || { ...DEFAULT_NOTIFICATION_PREFERENCES };
      user.notificationPreferences = { ...current, ...updates };
      await user.save();

      res.json({ notificationPreferences: user.notificationPreferences });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: 'Invalid input', details: error.issues });
      }
      console.error('Update notification preferences error:', safeError(error));
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// PATCH /auth/me (update profile)
router.patch('/me', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const data = updateProfileSchema.parse(req.body);
    const user = await User.findById(userId).select('-avatarUrl -pushDevices');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (typeof data.name === 'string') {
      user.name = data.name.trim();
    }
    if (typeof data.avatarUrl === 'string' && !/^https?:\/\//i.test(data.avatarUrl)) {
      if (!parseImageDataUrl(data.avatarUrl)) {
        return res.status(400).json({ error: 'avatarUrl must be a supported base64 image' });
      }
      user.avatarUrl = data.avatarUrl;
    } else if (data.avatarUrl === null) {
      user.avatarUrl = undefined;
      user.markModified('avatarUrl');
      user.avatarVersion = undefined;
    }
    await user.save();

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      isEmailVerified: user.isEmailVerified,
      avatarVersion: user.avatarVersion,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Update profile error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/request-email-change (send OTP to new address; must confirm with /confirm-email-change)
router.post('/request-email-change', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { newEmail, password } = requestEmailChangeSchema.parse(req.body);
    const userIdObj = new mongoose.Types.ObjectId(userId);

    const user = await User.findById(userIdObj).select('-avatarUrl -pushDevices');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (newEmail === user.email) {
      return res.status(400).json({ error: 'This is already your email address' });
    }

    if (password !== undefined) {
      const attempt = await takeQuota(passwordCheckLimits(userId));
      if (!attempt.ok) return res.status(429).json(TOO_MANY);
      if (!(await bcrypt.compare(password, user.passwordHash))) {
        return res.status(400).json({ error: 'Password is incorrect' });
      }
      await attempt.refund();
    }

    const taken = await User.exists({
      email: newEmail,
      _id: { $ne: userIdObj },
    });
    if (taken) {
      return res.status(400).json({ error: 'An account with this email already exists' });
    }

    if (!(await takeQuota(await emailLimits('change', newEmail, req.ip, userId))).ok) return res.status(429).json(TOO_MANY);

    await EmailVerificationToken.deleteMany({ userId: userIdObj });

    const otp = generateOtp();
    const verificationToken = buildOtpToken({
      userId: userIdObj,
      otp,
      newEmail,
    });
    await verificationToken.save();

    try {
      await sendEmailChangeVerificationEmail(newEmail, user.name, otp);
    } catch (emailError) {
      console.error('Failed to send email change verification:', safeError(emailError));
      await EmailVerificationToken.deleteOne({ _id: verificationToken._id });
      return res.status(500).json({ error: 'Failed to send verification email' });
    }

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Request email change error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/confirm-email-change
router.post('/confirm-email-change', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { newEmail, otp } = confirmEmailChangeSchema.parse(req.body);
    const userIdObj = new mongoose.Types.ObjectId(userId);

    const user = await User.findById(userIdObj).select('-avatarUrl -pushDevices');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (newEmail === user.email) {
      return res.status(400).json({ error: 'This is already your email address' });
    }

    const verificationToken = await EmailVerificationToken.findOne({
      userId: userIdObj,
      newEmail,
    });

    if (!verificationToken) {
      return res.status(400).json({ error: 'Invalid OTP' });
    }

    if (verificationToken.expiresAt < new Date()) {
      await EmailVerificationToken.deleteOne({ _id: verificationToken._id });
      return res.status(410).json({ error: 'OTP has expired' });
    }

    const attempt = await checkOtp(verificationToken, otp);
    if (attempt !== 'ok') {
      const canRetry = attempt === 'retry';
      return res.status(400).json({
        error: canRetry ? 'Invalid OTP' : 'Too many invalid attempts. Request a new code.',
      });
    }

    const taken = await User.exists({
      email: newEmail,
      _id: { $ne: userIdObj },
    });
    if (taken) {
      return res.status(400).json({ error: 'An account with this email already exists' });
    }

    const oldEmail = user.email;
    user.email = newEmail;
    user.isEmailVerified = true;
    await user.save();
    // Codes sent to the old address must not open the account any more.
    await EmailVerificationToken.deleteMany({ userId: userIdObj });
    runInBackground(sendEmailChangedNotice(oldEmail, user.name).catch((error) => {
      console.error('Failed to send email change notice:', safeError(error));
    }));

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      isEmailVerified: user.isEmailVerified,
      avatarVersion: user.avatarVersion,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Confirm email change error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/change-password
router.post('/change-password', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const data = changePasswordSchema.parse(req.body);
    if (passwordTooLong(data.newPassword)) return res.status(400).json(PASSWORD_TOO_LONG);

    const user = await User.findById(userId).select('-avatarUrl -pushDevices');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const attempt = await takeQuota(passwordCheckLimits(userId));
    if (!attempt.ok) return res.status(429).json(TOO_MANY);
    const ok = await bcrypt.compare(data.currentPassword, user.passwordHash);
    if (!ok) {
      return res.status(400).json({ error: 'Current password is incorrect' });
    }
    await attempt.refund();

    user.passwordHash = await bcrypt.hash(data.newPassword, 10);
    if (data.signOutOthers) user.sessionsValidAfter = sessionRevocationTime(user.sessionsValidAfter);
    await user.save();
    // Codes asked for with the old password must not open the account any more.
    await EmailVerificationToken.deleteMany({
      userId: user._id,
      $or: [{ passwordReset: true }, { newEmail: { $exists: true } }],
    });
    invalidateSessionCache(userId);

    res.json(data.signOutOthers
      ? { success: true, token: createSessionToken(userId, user.sessionsValidAfter) }
      : { success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Change password error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/delete-account
router.post('/delete-account', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const data = deleteAccountSchema.parse(req.body);
    const userIdObj = new mongoose.Types.ObjectId(userId);

    const user = await User.findById(userIdObj).select('-avatarUrl -pushDevices');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const attempt = await takeQuota(passwordCheckLimits(userId));
    if (!attempt.ok) return res.status(429).json(TOO_MANY);
    const ok = await bcrypt.compare(data.password, user.passwordHash);
    if (!ok) {
      return res.status(400).json({ error: 'Password is incorrect' });
    }
    await attempt.refund();

    // Prevent orphaning households
    const ownsHousehold = () => Household.exists({ ownerId: userIdObj });
    const mustTransfer = { error: 'You must transfer or delete your household(s) before deleting your account.' };
    if (await ownsHousehold()) {
      return res.status(400).json(mustTransfer);
    }

    const households = await Household.find({ members: userIdObj }).select('members name').lean();

    // Remove user from household memberships, block lists and mute lists.
    await Household.updateMany(
      { ownerId: { $ne: userIdObj }, $or: [{ members: userIdObj }, { blockedUserIds: userIdObj }, { notificationMutedBy: userIdObj }] },
      { $pull: { members: userIdObj, blockedUserIds: userIdObj, notificationMutedBy: userIdObj } }
    );
    // Someone may have handed over a household since the check above. Only members can be
    // made owner, so after the update no further household can arrive.
    if (await ownsHousehold()) {
      return res.status(400).json(mustTransfer);
    }

    // Cleanup verification tokens
    await EmailVerificationToken.deleteMany({ userId: userIdObj });

    // Delete user
    await User.deleteOne({ _id: userIdObj });
    invalidateSessionCache(userId);

    runInBackground(
      Promise.all(households.map((household) => notificationService.notifyMemberLeft(
        household.members.map(String), userId, user.name, household.name, household._id.toString()
      ))),
      'Notification'
    );

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Delete account error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/verify-email
router.post('/verify-email', otpRateLimiter, async (req: Request, res: Response) => {
  try {
    const { email, otp } = verifyOtpSchema.parse(req.body);
    
    // Find user
    const user = await User.findOne({ email }).select('-avatarUrl -pushDevices');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Signup / resend verification tokens only (not email-change OTPs)
    const verificationToken = await EmailVerificationToken.findOne({
      userId: user._id,
      newEmail: { $exists: false },
      passwordReset: { $ne: true },
    });
    
    if (!verificationToken) {
      return res.status(400).json({ error: 'Invalid OTP' });
    }

    // Check expiration
    if (verificationToken.expiresAt < new Date()) {
      await EmailVerificationToken.deleteOne({ _id: verificationToken._id });
      return res.status(410).json({ error: 'OTP has expired' });
    }

    const attempt = await checkOtp(verificationToken, otp);
    if (attempt !== 'ok') {
      const canRetry = attempt === 'retry';
      return res.status(400).json({
        error: canRetry ? 'Invalid OTP' : 'Too many invalid attempts. Request a new code.',
      });
    }

    // Update user
    user.isEmailVerified = true;
    await user.save();
    await rememberNetwork(email, req.ip);

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Verify email error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/resend-verification
router.post('/resend-verification', otpRateLimiter, async (req: Request, res: Response) => {
  try {
    const { email } = resendVerificationSchema.parse(req.body);
    // Before the lookup, so the answer never tells whether the account exists.
    if (!(await takeQuota(await emailLimits('verify', email, req.ip))).ok) return res.status(429).json(TOO_MANY);

    const user = await User.findOne({ email }).select('-avatarUrl -pushDevices');
    // The same answer whether the account is missing, confirmed or not
    const sent = { message: 'If the email exists and is not verified, a verification email has been sent' };
    if (!user || user.isEmailVerified) return res.json(sent);

    // Delete old signup OTPs only (keep pending email-change and password-reset tokens)
    await EmailVerificationToken.deleteMany({
      userId: user._id,
      newEmail: { $exists: false },
      passwordReset: { $ne: true },
    });

    // Generate new 6-digit OTP
    const otp = generateOtp();
    const verificationToken = buildOtpToken({
      userId: user._id,
      otp,
    });
    await verificationToken.save();

    // Send email
    try {
      await sendVerificationEmail(user.email, user.name, otp);
    } catch (emailError) {
      console.error('Failed to send verification email:', safeError(emailError));
      return res.status(500).json({ error: 'Failed to send email' });
    }

    res.json(sent);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Resend verification error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/forgot-password
router.post('/forgot-password', otpRateLimiter, async (req: Request, res: Response) => {
  try {
    const { email } = forgotPasswordSchema.parse(req.body);
    // Before the lookup, so the answer never tells whether the account exists.
    if (!(await takeQuota(await emailLimits('reset', email, req.ip))).ok) return res.status(429).json(TOO_MANY);

    const user = await User.findOne({ email }).select('-avatarUrl -pushDevices');
    if (!user) {
      return res.json({
        message: 'If an account exists for this email, a reset code has been sent',
      });
    }

    await EmailVerificationToken.deleteMany({ userId: user._id, passwordReset: true });

    const otp = generateOtp();
    const verificationToken = buildOtpToken({
      userId: user._id,
      otp,
      passwordReset: true,
    });
    await verificationToken.save();

    try {
      await sendPasswordResetEmail(user.email, user.name, otp);
    } catch (emailError) {
      console.error('Failed to send password reset email:', safeError(emailError));
      await EmailVerificationToken.deleteOne({ _id: verificationToken._id });
      return res.status(500).json({ error: 'Failed to send reset email' });
    }

    res.json({
      message: 'If an account exists for this email, a reset code has been sent',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Forgot password error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/reset-password
router.post('/reset-password', otpRateLimiter, async (req: Request, res: Response) => {
  try {
    const { email, otp, newPassword } = resetPasswordSchema.parse(req.body);
    if (passwordTooLong(newPassword)) return res.status(400).json(PASSWORD_TOO_LONG);

    const user = await User.findOne({ email }).select('-avatarUrl -pushDevices');
    if (!user) {
      return res.status(400).json({ error: 'Invalid or expired reset code' });
    }

    const verificationToken = await EmailVerificationToken.findOne({
      userId: user._id,
      passwordReset: true,
    });

    if (!verificationToken) {
      return res.status(400).json({ error: 'Invalid or expired reset code' });
    }

    if (verificationToken.expiresAt < new Date()) {
      await EmailVerificationToken.deleteOne({ _id: verificationToken._id });
      return res.status(410).json({ error: 'Reset code has expired' });
    }

    const attempt = await checkOtp(verificationToken, otp);
    if (attempt !== 'ok') {
      const canRetry = attempt === 'retry';
      return res.status(400).json({
        error: canRetry ? 'Invalid or expired reset code' : 'Too many invalid attempts. Request a new reset code.',
      });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    // The code went to this address, so it is confirmed too.
    user.isEmailVerified = true;
    user.sessionsValidAfter = sessionRevocationTime(user.sessionsValidAfter);
    await user.save();
    await EmailVerificationToken.deleteMany({ userId: user._id });
    invalidateSessionCache(user._id.toString());
    await rememberNetwork(email, req.ip);

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Reset password error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/push-token - Register push notification token
const pushTokenSchema = z.object({
  pushToken: optionalTrimmedString(400).refine((value) => !!value, {
    message: 'Push token is required',
  }),
  language: z.unknown().optional(),
  timeZone: z.unknown().optional(),
});

router.post('/push-token', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { pushToken, language, timeZone } = pushTokenSchema.parse(req.body);

    // A phone belongs to whoever signed in last; otherwise it keeps getting the previous person's alerts.
    await User.updateMany(
      { 'pushDevices.token': pushToken, _id: { $ne: userId } },
      { $pull: { pushDevices: { token: pushToken } } }
    );
    // One document update serializes concurrent registrations and replaces any entry for this token.
    await User.updateOne({ _id: userId }, [{
      $set: {
        pushDevices: {
          $slice: [{
            $sortArray: {
              input: {
                $concatArrays: [
                  [{
                    token: { $literal: pushToken },
                    language: { $literal: pushLanguage(language) },
                    timeZone: { $literal: pushTimeZone(timeZone) },
                    updatedAt: '$$NOW',
                  }],
                  { $filter: {
                    input: { $ifNull: ['$pushDevices', []] },
                    as: 'device',
                    cond: { $ne: ['$$device.token', { $literal: pushToken }] },
                  } },
                ],
              },
              sortBy: { updatedAt: -1 },
            },
          }, 5],
        },
      },
    }], { updatePipeline: true });

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Push token error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/logout - End this login, and stop notifications to this phone
const logoutSchema = z.object({ pushToken: optionalTrimmedString(400) });

router.post('/logout', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { userId, sessionId } = req.user!;
    const { pushToken } = logoutSchema.parse(req.body ?? {});
    await User.updateOne({ _id: userId }, {
      ...endSessionUpdate(sessionId),
      ...(pushToken ? { $pull: { pushDevices: { token: pushToken } } } : {}),
    });
    invalidateSessionCache(userId);
    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Logout error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /auth/push-token - Remove push notification token (logout)
router.delete('/push-token', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const pushToken = optionalTrimmedString(400).parse(req.body?.pushToken ?? req.query.pushToken);
    await User.updateOne({ _id: userId }, pushToken
      ? { $pull: { pushDevices: { token: pushToken } } }
      : { $set: { pushDevices: [] } });

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Remove push token error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

