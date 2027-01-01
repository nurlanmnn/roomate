import express, { Request, Response } from 'express';
import { z } from 'zod';
import { Expense } from '../models/Expense';
import { Settlement } from '../models/Settlement';
import { User } from '../models/User';
import { authMiddleware } from '../middleware/auth';
import { computeBalancesWithSince } from '../utils/balancesAggregate';
import { computeExpenseInsights } from '../utils/expenseInsightsAggregate';
import { computeHomeExpenseSummary } from '../utils/expenseHomeSummary';
import { checkHouseholdMember } from '../utils/householdAccess';
import { notificationService } from '../services/notificationService';
import { runInBackground } from '../utils/background';
import mongoose from 'mongoose';
import { isoDateSchema, objectIdSchema, optionalTrimmedString, trimmedString } from '../utils/validation';
import { USER_SUMMARY_SELECT } from '../utils/mediaLinks';
import { resolveShares, roundMoney, toCents } from '../utils/money';

const router = express.Router();

const expenseShareSchema = z.object({
  userId: objectIdSchema,
  amount: z.number().min(0),
});

const createExpenseSchema = z.object({
  /** Client-generated id, reused on retries so a lost response can't add an expense twice. */
  clientId: objectIdSchema.optional(),
  householdId: objectIdSchema,
  description: trimmedString(1, 200),
  totalAmount: z.number().min(0.01).max(1e10),
  paidBy: objectIdSchema,
  participants: z.array(objectIdSchema).min(1).max(100),
  splitMethod: z.enum(['even', 'manual']),
  shares: z.array(expenseShareSchema).max(100),
  date: isoDateSchema,
  category: optionalTrimmedString(80),
});

const updateExpenseSchema = z.object({
  description: trimmedString(1, 200),
  totalAmount: z.number().min(0.01).max(1e10),
  paidBy: objectIdSchema,
  participants: z.array(objectIdSchema).min(1).max(100),
  splitMethod: z.enum(['even', 'manual']),
  shares: z.array(expenseShareSchema).max(100),
  date: isoDateSchema,
  category: optionalTrimmedString(80),
});

const householdParamsSchema = z.object({
  householdId: objectIdSchema,
});

const expenseIdParamsSchema = z.object({
  id: objectIdSchema,
});

const householdExpensesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  skip: z.coerce.number().int().min(0).max(100000).optional(),
});

// GET /expenses/household/:householdId
// Optional ?limit=&skip= for pagination (newest first). Omit both for full list (e.g. home aggregates).
router.get('/household/:householdId', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { householdId } = householdParamsSchema.parse(req.params);
    const access = await checkHouseholdMember(householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const query = householdExpensesQuerySchema.safeParse(req.query);
    if (!query.success) {
      return res.status(400).json({ error: 'Invalid query', details: query.error.flatten() });
    }

    const { limit, skip } = query.data;
    // Cap unpaginated reads so a large household can't pull thousands of fully
    // populated expense docs in one response. Callers that need the full list
    // (home aggregates) now go through the dedicated aggregation endpoints.
    const DEFAULT_UNPAGINATED_CAP = 500;
    const usePagination = limit !== undefined;

    const filter = { householdId };

    if (usePagination) {
      const take = limit ?? 50;
      const offset = skip ?? 0;
      const [items, total] = await Promise.all([
        Expense.find(filter)
          .populate('createdBy', USER_SUMMARY_SELECT)
          .populate('paidBy', USER_SUMMARY_SELECT)
          .populate('participants', USER_SUMMARY_SELECT)
          .sort({ date: -1, _id: -1 })
          .skip(offset)
          .limit(take)
          .lean()
          .exec(),
        Expense.countDocuments(filter),
      ]);
      res.json({ items, total });
      return;
    }

    const expenses = await Expense.find(filter)
      .populate('createdBy', USER_SUMMARY_SELECT)
      .populate('paidBy', USER_SUMMARY_SELECT)
      .populate('participants', USER_SUMMARY_SELECT)
      .sort({ date: -1, _id: -1 })
      .limit(DEFAULT_UNPAGINATED_CAP)
      .lean()
      .exec();
    res.json(expenses);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Get expenses error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /expenses/household/:householdId/balances
router.get('/household/:householdId/balances', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { householdId } = householdParamsSchema.parse(req.params);
    const access = await checkHouseholdMember(householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const balancesWithSinceDate = await computeBalancesWithSince(householdId);

    res.json(balancesWithSinceDate);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Get balances error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/** Max rows returned for balance-history feed (each side). Keeps one response small. */
const BALANCE_HISTORY_FEED_CAP = 2000;

// GET /expenses/household/:householdId/balance-history-feed
// Slim, single-shot payload for the mobile Balance History screen — no populated
// user blobs, no settlement proof images, no client-side pagination loop.
router.get(
  '/household/:householdId/balance-history-feed',
  authMiddleware,
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const { householdId } = householdParamsSchema.parse(req.params);
      const access = await checkHouseholdMember(householdId, userId);
      if (!access.ok) {
        return res.status(access.status).json({ error: access.error });
      }

      const [expenses, settlements] = await Promise.all([
        Expense.find({ householdId })
          .select('description totalAmount paidBy shares date createdAt')
          .sort({ date: -1, _id: -1 })
          .limit(BALANCE_HISTORY_FEED_CAP)
          .lean()
          .exec(),
        Settlement.find({ householdId })
          .select('fromUserId toUserId amount date createdAt')
          .sort({ date: -1, _id: -1 })
          .limit(BALANCE_HISTORY_FEED_CAP)
          .lean()
          .exec(),
      ]);

      res.json({ expenses, settlements });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: 'Invalid input', details: error.issues });
      }
      console.error('Get balance history feed error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// POST /expenses
router.post('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const data = createExpenseSchema.parse(req.body);

    // Verify household exists and user is member
    const access = await checkHouseholdMember(data.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }
    const household = access.household;
    const userIdObjectId = new mongoose.Types.ObjectId(userId);

    // Validate participants are all members
    const participantIds = data.participants.map(p => p.toString());
    const memberIds = household.members.map(m => m.toString());
    
    for (const participantId of participantIds) {
      if (!memberIds.includes(participantId)) {
        return res.status(400).json({ error: `User ${participantId} is not a member of this household` });
      }
    }

    // Validate paidBy is a member
    if (!memberIds.includes(data.paidBy)) {
      return res.status(400).json({ error: 'Payer must be a member of the household' });
    }

    const resolved = resolveShares(data);
    if (!resolved.ok) {
      return res.status(400).json({ error: resolved.error });
    }

    let expense = new Expense({
      ...(data.clientId ? { _id: data.clientId } : {}),
      householdId: data.householdId,
      createdBy: userIdObjectId,
      description: data.description,
      totalAmount: roundMoney(data.totalAmount),
      paidBy: data.paidBy,
      participants: data.participants,
      splitMethod: data.splitMethod,
      shares: resolved.shares,
      date: new Date(data.date),
      category: data.category,
    });
    let alreadySaved = false;
    try {
      await expense.save();
    } catch (error) {
      if (!data.clientId || (error as { code?: number }).code !== 11000) throw error;
      // A retry of a request that already went through: return the original record.
      const existing = await Expense.findOne({
        _id: data.clientId,
        householdId: data.householdId,
        createdBy: userIdObjectId,
        totalAmount: roundMoney(data.totalAmount),
        paidBy: data.paidBy,
      });
      const splitKey = (shares: { userId: unknown; amount: number }[]) =>
        shares.map((s) => `${s.userId}:${toCents(s.amount)}`).sort().join();
      if (!existing || splitKey(existing.shares) !== splitKey(resolved.shares)) {
        return res.status(409).json({ error: 'This expense was already saved with different details' });
      }
      expense = existing;
      alreadySaved = true;
    }

    const [, creator] = await Promise.all([
      expense.populate([
        { path: 'createdBy', select: USER_SUMMARY_SELECT },
        { path: 'paidBy', select: USER_SUMMARY_SELECT },
        { path: 'participants', select: USER_SUMMARY_SELECT },
      ]),
      User.findById(userId).select('name').lean(),
    ]);

    // Send notification to household members
    if (creator && !alreadySaved) {
      runInBackground(
      notificationService.notifyExpenseAdded(
        household.members.map(m => m.toString()),
        userId,
        creator.name,
        data.description,
        data.totalAmount,
        data.householdId,
        household.name,
        household.currency,
        expense._id.toString()
      ),
      'Notification'
    );
    }

    res.status(alreadySaved ? 200 : 201).json(expense);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Create expense error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /expenses/household/:householdId/home-summary — aggregates only (mobile home dashboard)
router.get('/household/:householdId/home-summary', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { householdId } = householdParamsSchema.parse(req.params);
    const access = await checkHouseholdMember(householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const summary = await computeHomeExpenseSummary(householdId, req.query.timeZone);
    res.json(summary);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Get home expense summary error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /expenses/household/:householdId/insights
router.get('/household/:householdId/insights', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { householdId } = householdParamsSchema.parse(req.params);
    const access = await checkHouseholdMember(householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const insights = await computeExpenseInsights(householdId, req.query.timeZone);

    res.json(insights);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Get insights error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /expenses/:id
router.put('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = expenseIdParamsSchema.parse(req.params);
    const expense = await Expense.findById(id);
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found' });
    }

    const access = await checkHouseholdMember(expense.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }
    const household = access.household;

    const creatorId = (expense as any).createdBy ? (expense as any).createdBy.toString() : expense.paidBy.toString();
    if (creatorId !== userId) {
      return res.status(403).json({ error: 'Only the creator can edit this expense' });
    }

    const data = updateExpenseSchema.parse(req.body);

    const memberIds = household.members.map(m => m.toString());
    const participantIds = data.participants.map(p => p.toString());
    for (const pid of participantIds) {
      if (!memberIds.includes(pid)) {
        return res.status(400).json({ error: `User ${pid} is not a member of this household` });
      }
    }

    if (!memberIds.includes(data.paidBy)) {
      return res.status(400).json({ error: 'Payer must be a member of the household' });
    }

    const resolved = resolveShares(data);
    if (!resolved.ok) {
      return res.status(400).json({ error: resolved.error });
    }

    expense.description = data.description;
    expense.totalAmount = roundMoney(data.totalAmount);
    expense.paidBy = data.paidBy as any;
    expense.participants = data.participants as any;
    expense.splitMethod = data.splitMethod;
    expense.shares = resolved.shares as any;
    expense.date = new Date(data.date);
    expense.category = data.category;

    await expense.save();

    await expense.populate([
      { path: 'createdBy', select: USER_SUMMARY_SELECT },
      { path: 'paidBy', select: USER_SUMMARY_SELECT },
      { path: 'participants', select: USER_SUMMARY_SELECT },
    ]);

    res.json(expense);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Update expense error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /expenses/:id
router.delete('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = expenseIdParamsSchema.parse(req.params);
    const expense = await Expense.findById(id);
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found' });
    }

    // Verify user is member of household
    const access = await checkHouseholdMember(expense.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    // Only the creator of the expense can delete it.
    // For legacy expenses that don't have createdBy, fall back to paidBy to avoid blocking deletes.
    const creatorId = (expense as any).createdBy ? (expense as any).createdBy.toString() : expense.paidBy.toString();
    if (creatorId !== userId) {
      return res.status(403).json({ error: 'Only the creator can delete this expense' });
    }

    await Expense.deleteOne({ _id: expense._id });

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Delete expense error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

