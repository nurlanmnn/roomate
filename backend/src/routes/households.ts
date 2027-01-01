import express, { Request, Response } from 'express';
import { z } from 'zod';
import { Household, IHousehold, SUPPORTED_CURRENCIES } from '../models/Household';
import { Expense } from '../models/Expense';
import { Settlement } from '../models/Settlement';
import { User } from '../models/User';
import { Report } from '../models/Report';
import { authMiddleware } from '../middleware/auth';
import { householdLimits, reportLimits, takeQuota } from '../utils/quota';
import { EMAIL_UNVERIFIED, needsVerifiedEmail } from '../utils/verifiedEmail';
import { inviteLimiter, reportLimiter } from '../middleware/security';
import { notificationService } from '../services/notificationService';
import { runInBackground } from '../utils/background';
import mongoose from 'mongoose';
import { createUniqueJoinCode } from '../utils/joinCode';
import { objectIdSchema, optionalMultilineString, optionalTrimmedString, trimmedString } from '../utils/validation';
import { USER_SUMMARY_SELECT } from '../utils/mediaLinks';
import { config } from '../config/env';
import { sendReportEmail } from '../config/mail';
import { safeError } from '../utils/safeError';
import { mediaOrigin } from '../middleware/mediaJson';
import { checkHouseholdMember } from '../utils/householdAccess';
import { computeHomeExpenseSummary } from '../utils/expenseHomeSummary';
import { computeBalancesWithSince } from '../utils/balancesAggregate';
import { getEventsPage, getShoppingStats, getSettlementsPage } from '../utils/householdReads';

const router = express.Router();

/** Ownership can change between reading a household and saving it, so the save checks it again. */
const saveAsOwner = async (household: IHousehold, userId: string): Promise<boolean> => {
  household.$where = { ownerId: new mongoose.Types.ObjectId(userId) };
  try {
    await household.save();
    return true;
  } catch (error) {
    if (error instanceof mongoose.Error.DocumentNotFoundError) return false;
    throw error;
  }
};

const currencySchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .refine(
    (val) => (SUPPORTED_CURRENCIES as readonly string[]).includes(val),
    { message: 'Unsupported currency' }
  );

const addressLocationSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
}).nullable().optional();

const createHouseholdSchema = z.object({
  name: trimmedString(1, 120),
  address: optionalTrimmedString(200),
  addressLocation: addressLocationSchema,
  currency: currencySchema.optional(),
});

const joinHouseholdSchema = z.object({
  joinCode: z.string().trim().regex(/^[A-Za-z0-9]{6,12}$/),
});

const householdIdParamsSchema = z.object({
  id: objectIdSchema,
});

const householdMemberParamsSchema = z.object({
  id: objectIdSchema,
  memberId: objectIdSchema,
});

const householdBlockedParamsSchema = z.object({
  id: objectIdSchema,
  userId: objectIdSchema,
});

const reportSchema = z.object({
  userId: objectIdSchema,
  reason: z.enum(['offensive', 'harassment', 'spam', 'other']),
  note: optionalMultilineString(1000),
});

// GET /households
router.get('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const households = await Household.find({
      members: new mongoose.Types.ObjectId(userId),
    })
      .populate('ownerId', USER_SUMMARY_SELECT)
      .populate('members', USER_SUMMARY_SELECT)
      .lean();

    res.json(households);
  } catch (error) {
    console.error('Get households error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /households
router.post('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { name, address, addressLocation, currency } = createHouseholdSchema.parse(req.body);
    if (await needsVerifiedEmail(userId)) return res.status(403).json(EMAIL_UNVERIFIED);
    if (!(await takeQuota(householdLimits(userId))).ok) {
      return res.status(429).json({ error: 'You have created a lot of households today. Please try again tomorrow.' });
    }

    const joinCode = await createUniqueJoinCode();
    if (!joinCode) {
      return res.status(500).json({ error: 'Failed to generate unique join code' });
    }

    const household = new Household({
      name,
      address,
      addressLocation: address ? addressLocation ?? undefined : undefined,
      ownerId: userId,
      members: [userId],
      joinCode,
      currency: currency || 'USD',
    });
    await household.save();

    await household.populate([
      { path: 'ownerId', select: USER_SUMMARY_SELECT },
      { path: 'members', select: USER_SUMMARY_SELECT },
    ]);

    res.status(201).json(household);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Create household error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /households/invite/:code
router.get('/invite/:code', authMiddleware, inviteLimiter, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { joinCode } = joinHouseholdSchema.parse({ joinCode: req.params.code });
    const household = await Household.findOne({ joinCode: joinCode.toUpperCase() })
      .select('name members +blockedUserIds')
      .lean();
    if (!household) {
      return res.status(404).json({ error: 'Invalid join code' });
    }

    if (household.blockedUserIds?.some(id => id.equals(userId))) {
      return res.status(403).json({ error: "You can't join this household.", code: 'BLOCKED' });
    }

    res.json({
      name: household.name,
      memberCount: household.members.length,
      alreadyMember: household.members.some(m => m.toString() === userId),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Preview invite error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /households/join
router.post('/join', authMiddleware, inviteLimiter, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { joinCode } = joinHouseholdSchema.parse(req.body);
    if (await needsVerifiedEmail(userId)) return res.status(403).json(EMAIL_UNVERIFIED);

    const userIdObj = new mongoose.Types.ObjectId(userId);
    const household = await Household.findOneAndUpdate(
      {
        joinCode: joinCode.toUpperCase(),
        members: { $ne: userIdObj },
        blockedUserIds: { $ne: userIdObj },
      },
      { $addToSet: { members: userIdObj } },
      { returnDocument: 'after' }
    );
    if (!household) {
      const existingHousehold = await Household.findOne({ joinCode: joinCode.toUpperCase() })
        .select('+blockedUserIds');
      if (!existingHousehold) {
        return res.status(404).json({ error: 'Invalid join code' });
      }
      if (existingHousehold.blockedUserIds?.some(id => id.equals(userIdObj))) {
        return res.status(403).json({ error: "You can't join this household.", code: 'BLOCKED' });
      }
      await existingHousehold.populate([
        { path: 'ownerId', select: USER_SUMMARY_SELECT },
        { path: 'members', select: USER_SUMMARY_SELECT },
      ]);
      return res.json(existingHousehold);
    }

    const [, newMember] = await Promise.all([
      household.populate([
        { path: 'ownerId', select: USER_SUMMARY_SELECT },
        { path: 'members', select: USER_SUMMARY_SELECT },
      ]),
      User.findById(userId).select('name').lean(),
    ]);

    // Notify existing members about new member
    if (newMember) {
      runInBackground(
      notificationService.notifyMemberAdded(
        household.members.map(m => m._id?.toString() || m.toString()),
        userId,
        newMember.name,
        household.name,
        household._id.toString()
      ),
      'Notification'
    );
    }

    res.json(household);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Join household error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /households/:id/blocked - List blocked users (owner only)
router.get('/:id/blocked', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const { id } = householdIdParamsSchema.parse(req.params);
    const household = await Household.findById(id).select('ownerId +blockedUserIds');
    if (!household) {
      return res.status(404).json({ error: 'Household not found' });
    }
    if (household.ownerId.toString() !== userId) {
      return res.status(403).json({ error: 'Only the owner can view blocked users' });
    }

    const users = await User.find({ _id: { $in: household.blockedUserIds || [] } })
      .select('_id name').lean();
    res.json(users);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Get blocked users error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /households/:id/blocked/:userId - Unblock a user (owner only)
router.delete('/:id/blocked/:userId', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const { id, userId: blockedUserId } = householdBlockedParamsSchema.parse(req.params);
    const household = await Household.findById(id).select('ownerId');
    if (!household) {
      return res.status(404).json({ error: 'Household not found' });
    }
    if (household.ownerId.toString() !== userId) {
      return res.status(403).json({ error: 'Only the owner can unblock users' });
    }

    const result = await Household.updateOne(
      { _id: id, ownerId: userId },
      { $pull: { blockedUserIds: new mongoose.Types.ObjectId(blockedUserId) } }
    );
    if (!result.matchedCount) {
      return res.status(403).json({ error: 'Only the owner can unblock users' });
    }
    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Unblock user error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /households/:id/reports
router.post('/:id/reports', authMiddleware, reportLimiter, async (req: Request, res: Response) => {
  try {
    const reporterId = req.user!.userId;
    const { id } = householdIdParamsSchema.parse(req.params);
    const { userId, reason, note } = reportSchema.parse(req.body);
    const access = await checkHouseholdMember(id, reporterId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const reportedUserId = new mongoose.Types.ObjectId(userId);
    if (reportedUserId.equals(reporterId)) {
      return res.status(400).json({ error: 'You cannot report yourself' });
    }
    const isMember = access.household.members.some(member => member.equals(reportedUserId));
    if (!isMember && !await Expense.exists({
      householdId: id,
      $or: [{ participants: reportedUserId }, { paidBy: reportedUserId }],
    })) {
      return res.status(404).json({ error: 'User not found in this household' });
    }

    if (!(await takeQuota(reportLimits(reporterId))).ok) {
      return res.status(429).json({ error: 'Too many reports, please try again later.' });
    }

    const report = new Report({ householdId: id, reporterId, reportedUserId, reason, note });
    await report.save();

    runInBackground((async () => {
      const [reporter, reported] = await Promise.all([
        User.findById(reporterId).select('name email').lean(),
        User.findById(reportedUserId).select('name').lean(),
      ]);
      await sendReportEmail({
        reportId: report._id.toString(),
        reason,
        note,
        reporter: { id: reporterId, name: reporter?.name || 'Deleted user', email: reporter?.email || '' },
        reported: { id: reportedUserId.toString(), name: reported?.name || 'Deleted user' },
        household: { id, name: access.household.name },
      });
    })().catch(error => console.error('Report email error:', safeError(error))), 'Report email');

    res.status(201).json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Report user error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /households/:id/dashboard
router.get('/:id/dashboard', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { id } = householdIdParamsSchema.parse(req.params);
    const access = await checkHouseholdMember(id, req.user!.userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [homeSummary, balances, events, shoppingStats, settlements] = await Promise.all([
      computeHomeExpenseSummary(id, req.query.timeZone),
      computeBalancesWithSince(id),
      getEventsPage(id, true, 40),
      getShoppingStats(id),
      getSettlementsPage({ householdId: id }, 5, 0, { origin: mediaOrigin(req), secret: config.jwtSecret }),
    ]);
    res.json({ homeSummary, balances, events: events.items, shoppingStats, settlements });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Get household dashboard error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /households/:id
router.get('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = householdIdParamsSchema.parse(req.params);
    const household = await Household.findById(id);
    if (!household) {
      return res.status(404).json({ error: 'Household not found' });
    }

    // Check if user is a member
    if (!household.members.some(m => m.toString() === userId)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    await household.populate([
      { path: 'ownerId', select: USER_SUMMARY_SELECT },
      { path: 'members', select: USER_SUMMARY_SELECT },
    ]);

    res.json(household);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Get household error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /households/:id - Update household (owner only)
const updateHouseholdSchema = z.object({
  name: trimmedString(1, 120).optional(),
  address: optionalTrimmedString(200),
  addressLocation: addressLocationSchema,
  currency: currencySchema.optional(),
});

router.put('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = householdIdParamsSchema.parse(req.params);
    const household = await Household.findById(id);
    if (!household) {
      return res.status(404).json({ error: 'Household not found' });
    }

    // Only owner can update household
    if (household.ownerId.toString() !== userId) {
      return res.status(403).json({ error: 'Only the owner can update household settings' });
    }

    const updates = updateHouseholdSchema.parse(req.body);

    if (updates.name !== undefined) {
      household.name = updates.name;
    }
    if (updates.address !== undefined) {
      household.address = updates.address || undefined;
      // Replacing address text invalidates its previous coordinates.
      household.addressLocation = updates.address
        ? updates.addressLocation ?? undefined
        : undefined;
    } else if (updates.addressLocation !== undefined) {
      household.addressLocation = household.address
        ? updates.addressLocation ?? undefined
        : undefined;
    }
    if (updates.currency !== undefined && updates.currency !== household.currency) {
      // Currency is locked once the household has any expenses or settlements —
      // existing numeric amounts are not converted, so changing the currency
      // would silently relabel historical data.
      const [expenseCount, settlementCount] = await Promise.all([
        Expense.countDocuments({ householdId: household._id }),
        Settlement.countDocuments({ householdId: household._id }),
      ]);
      if (expenseCount > 0 || settlementCount > 0) {
        return res.status(409).json({
          error:
            'Currency is locked once this household has expenses or settlements. To use a different currency, create a new household.',
          code: 'CURRENCY_LOCKED',
          expenseCount,
          settlementCount,
        });
      }
      household.currency = updates.currency as typeof household.currency;
    }

    if (!(await saveAsOwner(household, userId))) {
      return res.status(403).json({ error: 'Only the owner can update household settings' });
    }

    await household.populate([
      { path: 'ownerId', select: USER_SUMMARY_SELECT },
      { path: 'members', select: USER_SUMMARY_SELECT },
    ]);

    // Notify members about household update
    runInBackground(
      notificationService.notifyHouseholdUpdated(
      household.members.map(m => m._id?.toString() || m.toString()),
      userId,
      household.name,
      household._id.toString()
    ),
      'Notification'
    );

    res.json(household);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Update household error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /households/:id/transaction-count — returns counts the mobile settings
// screen uses to decide whether currency can still be changed.
router.get('/:id/transaction-count', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = householdIdParamsSchema.parse(req.params);
    const household = await Household.findById(id).select('_id members');
    if (!household) {
      return res.status(404).json({ error: 'Household not found' });
    }

    if (!household.members.some(m => m.toString() === userId)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const [expenseCount, settlementCount] = await Promise.all([
      Expense.countDocuments({ householdId: household._id }),
      Settlement.countDocuments({ householdId: household._id }),
    ]);

    res.json({ expenseCount, settlementCount });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Transaction count error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /households/:id/notification-mute — set whether the *current user* mutes
// notifications for this specific household. Combined with each user's global
// notificationPreferences server-side.
const householdMuteSchema = z.object({
  muted: z.boolean(),
});

router.put('/:id/notification-mute', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = householdIdParamsSchema.parse(req.params);
    const { muted } = householdMuteSchema.parse(req.body);

    const household = await Household.findById(id);
    if (!household) {
      return res.status(404).json({ error: 'Household not found' });
    }

    if (!household.members.some((m) => m.toString() === userId)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const userIdObj = new mongoose.Types.ObjectId(userId);
    const alreadyMuted = household.notificationMutedBy?.some((id) => id.toString() === userId);

    if (muted && !alreadyMuted) {
      household.notificationMutedBy = [...(household.notificationMutedBy || []), userIdObj];
      await household.save();
    } else if (!muted && alreadyMuted) {
      household.notificationMutedBy = (household.notificationMutedBy || []).filter(
        (id) => id.toString() !== userId
      );
      await household.save();
    }

    res.json({ muted: !!muted });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Toggle household mute error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /households/:id/regenerate-invite — new join code (owner only)
router.post('/:id/regenerate-invite', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = householdIdParamsSchema.parse(req.params);
    const household = await Household.findById(id);
    if (!household) {
      return res.status(404).json({ error: 'Household not found' });
    }

    if (household.ownerId.toString() !== userId) {
      return res.status(403).json({ error: 'Only the owner can regenerate the invite code' });
    }

    const joinCode = await createUniqueJoinCode();
    if (!joinCode) {
      return res.status(500).json({ error: 'Failed to generate unique join code' });
    }

    household.joinCode = joinCode;
    if (!(await saveAsOwner(household, userId))) {
      return res.status(403).json({ error: 'Only the owner can regenerate the invite code' });
    }

    await household.populate([
      { path: 'ownerId', select: USER_SUMMARY_SELECT },
      { path: 'members', select: USER_SUMMARY_SELECT },
    ]);

    res.json(household);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Regenerate invite error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /households/:id/owner - Transfer ownership (owner only)
router.post('/:id/owner', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = householdIdParamsSchema.parse(req.params);
    const { userId: targetId } = z.object({ userId: objectIdSchema }).parse(req.body);
    const household = await Household.findById(id);
    if (!household) {
      return res.status(404).json({ error: 'Household not found' });
    }
    if (household.ownerId.toString() !== userId) {
      return res.status(403).json({ error: 'Only the owner can transfer ownership' });
    }
    if (household.ownerId.equals(targetId)) {
      return res.status(400).json({ error: 'Member is already the owner' });
    }
    const targetIdObj = new mongoose.Types.ObjectId(targetId);
    if (!household.members.some(m => m.equals(targetIdObj))) {
      return res.status(404).json({ error: 'Member not found in this household' });
    }

    const updatedHousehold = await Household.findOneAndUpdate(
      { _id: id, ownerId: userId, members: targetIdObj },
      { $set: { ownerId: targetIdObj } },
      { returnDocument: 'after' }
    );
    if (!updatedHousehold) {
      return res.status(409).json({ error: 'The household just changed. Try again.' });
    }
    await updatedHousehold.populate([
      { path: 'ownerId', select: USER_SUMMARY_SELECT },
      { path: 'members', select: USER_SUMMARY_SELECT },
    ]);

    runInBackground((async () => {
      const actor = await User.findById(userId).select('name').lean();
      if (actor) {
        await notificationService.notifyOwnerChanged(targetId, actor.name, false, updatedHousehold.name, id);
      }
    })(), 'Notification');

    res.json(updatedHousehold);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Transfer ownership error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /households/:id/leave
router.post('/:id/leave', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = householdIdParamsSchema.parse(req.params);
    const household = await Household.findById(id);
    if (!household) {
      return res.status(404).json({ error: 'Household not found' });
    }

    // Check if user is a member
    if (!household.members.some(m => m.toString() === userId)) {
      return res.status(403).json({ error: 'Not a member of this household' });
    }

    const userIdObj = new mongoose.Types.ObjectId(userId);
    const isOwner = household.ownerId.toString() === userId;

    if (household.members.length === 1) {
      const deletedHousehold = await Household.findOneAndDelete({
        _id: id, ownerId: household.ownerId, members: { $all: [userIdObj], $size: 1 },
      });
      if (!deletedHousehold) {
        return res.status(409).json({ error: 'The household just changed. Try again.' });
      }
      return res.json({ success: true, deleted: true });
    }

    const newOwner = isOwner ? household.members.find(m => m.toString() !== userId)! : undefined;
    const updatedHousehold = await Household.findOneAndUpdate(
      {
        _id: id,
        ownerId: isOwner ? userIdObj : { $ne: userIdObj },
        members: { $all: newOwner ? [userIdObj, newOwner] : [userIdObj] },
      },
      {
        $pull: { members: userIdObj, notificationMutedBy: userIdObj },
        ...(newOwner ? { $set: { ownerId: newOwner } } : {}),
      },
      { returnDocument: 'after' }
    );
    if (!updatedHousehold) {
      return res.status(409).json({ error: 'The household just changed. Try again.' });
    }

    runInBackground((async () => {
      const actor = await User.findById(userId).select('name').lean();
      if (!actor) return;
      await Promise.all([
        notificationService.notifyMemberLeft(
          updatedHousehold.members.map(String).filter(id => id !== newOwner?.toString()),
          userId, actor.name, updatedHousehold.name, id
        ),
        ...(newOwner ? [notificationService.notifyOwnerChanged(
          newOwner.toString(), actor.name, true, updatedHousehold.name, id
        )] : []),
      ]);
    })(), 'Notification');

    if (newOwner) {
      return res.json({ success: true, newOwnerId: newOwner.toString() });
    }

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Leave household error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /households/:id/members/:memberId - Remove a member (owner only)
router.delete('/:id/members/:memberId', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id, memberId } = householdMemberParamsSchema.parse(req.params);
    const block = req.query.block === 'true';
    const household = await Household.findById(id);
    if (!household) {
      return res.status(404).json({ error: 'Household not found' });
    }

    // Only owner can remove members
    if (household.ownerId.toString() !== userId) {
      return res.status(403).json({ error: 'Only the owner can remove members' });
    }

    // Prevent removing the owner from the members list
    if (household.ownerId.equals(memberId)) {
      return res.status(400).json({ error: 'Owner cannot be removed from the household' });
    }

    const memberIdObj = new mongoose.Types.ObjectId(memberId);
    if (!household.members.some(m => m.equals(memberIdObj))) {
      return res.status(404).json({ error: 'Member not found in this household' });
    }

    const joinCode = await createUniqueJoinCode();
    if (!joinCode) {
      return res.status(500).json({ error: 'Failed to generate unique join code' });
    }
    const updatedHousehold = await Household.findOneAndUpdate(
      { _id: id, ownerId: userId, members: memberIdObj },
      {
        $pull: { members: memberIdObj },
        $set: { joinCode },
        ...(block ? { $addToSet: { blockedUserIds: memberIdObj } } : {}),
      },
      { returnDocument: 'after' }
    );
    if (!updatedHousehold) {
      return res.status(404).json({ error: 'Member not found in this household' });
    }
    await updatedHousehold.populate([
      { path: 'ownerId', select: USER_SUMMARY_SELECT },
      { path: 'members', select: USER_SUMMARY_SELECT },
    ]);

    // Notify the removed member
    runInBackground(
      notificationService.notifyMemberRemoved(
      memberId,
      updatedHousehold.name
    ),
      'Notification'
    );

    res.json(updatedHousehold);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Remove member error:', safeError(error));
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /households/:id - Delete household (owner only)
router.delete('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = householdIdParamsSchema.parse(req.params);
    const household = await Household.findById(id);
    if (!household) {
      return res.status(404).json({ error: 'Household not found' });
    }

    // Only owner can delete household
    if (household.ownerId.toString() !== userId) {
      return res.status(403).json({ error: 'Only the owner can delete the household' });
    }

    // Notify all members before deletion
    const memberIds = household.members.map(m => m.toString());
    const householdName = household.name;

    const deleted = await Household.deleteOne({ _id: household._id, ownerId: household.ownerId });
    if (!deleted.deletedCount) {
      return res.status(403).json({ error: 'Only the owner can delete the household' });
    }

    // Notify members about deletion
    runInBackground(
      notificationService.notifyHouseholdDeleted(
      memberIds,
      userId,
      householdName
    ),
      'Notification'
    );

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Delete household error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

