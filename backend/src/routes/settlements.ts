import express, { Request, Response } from 'express';
import { z } from 'zod';
import { notificationService } from '../services/notificationService';
import { runInBackground } from '../utils/background';
import { Settlement } from '../models/Settlement';
import { Expense } from '../models/Expense';
import { authMiddleware } from '../middleware/auth';
import { checkHouseholdMember } from '../utils/householdAccess';
import { isoDateSchema, objectIdSchema, optionalMultilineString, optionalTrimmedString } from '../utils/validation';
import { photoLimits, takeQuota } from '../utils/quota';
import { roundMoney } from '../utils/money';
import { computeBalancesWithSince } from '../utils/balancesAggregate';
import { USER_SUMMARY_SELECT } from '../utils/mediaLinks';
import { config } from '../config/env';
import { mediaOrigin } from '../middleware/mediaJson';
import { getSettlementsPage, settlementsQuery, addProofLinks } from '../utils/householdReads';

const router = express.Router();

const createSettlementSchema = z.object({
  /** Client-generated id, reused on retries so a lost response can't record a payment twice. */
  clientId: objectIdSchema.optional(),
  householdId: objectIdSchema,
  fromUserId: objectIdSchema,
  toUserId: objectIdSchema,
  amount: z.number().min(0.01).max(1e10),
  method: optionalTrimmedString(120),
  note: optionalMultilineString(2000),
  date: isoDateSchema,
  /** The person owed is writing the debt off, so it can never exceed what is owed right now. */
  forgive: z.boolean().optional(),
  proofImageUrl: z.string().trim().max(1000000).optional(), // Accept data URLs (base64 images can be large)
});

const householdParamsSchema = z.object({
  householdId: objectIdSchema,
});

const householdSettlementsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  skip: z.coerce.number().int().min(0).max(100000).optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
  toUserId: objectIdSchema.optional(),
  proofOnly: z
    .preprocess((v) => (v === 'true' || v === true ? true : v === 'false' || v === false ? false : v), z.boolean())
    .optional(),
  /** Include expiring proof links without loading image blobs into lists. */
  includeProof: z
    .preprocess((v) => (v === 'true' || v === true ? true : v === 'false' || v === false ? false : v), z.boolean())
    .optional(),
});

// GET /settlements/household/:householdId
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

    const query = householdSettlementsQuerySchema.safeParse(req.query);
    if (!query.success) {
      return res.status(400).json({ error: 'Invalid query', details: query.error.flatten() });
    }

    const { limit, skip, fromDate, toDate, toUserId, proofOnly, includeProof } = query.data;
    const withProof = includeProof === true;
    const filter: Record<string, unknown> = { householdId };

    if (fromDate || toDate) {
      filter.date = {
        ...(fromDate ? { $gte: new Date(fromDate) } : {}),
        ...(toDate ? { $lte: new Date(toDate) } : {}),
      };
    }
    if (toUserId) {
      filter.toUserId = toUserId;
    }
    if (proofOnly) {
      filter.proofImageUrl = { $exists: true, $nin: [null, ''] };
    }

    if (limit !== undefined) {
      res.json(await getSettlementsPage(filter, limit, skip ?? 0,
        withProof ? { origin: mediaOrigin(req), secret: config.jwtSecret } : undefined));
      return;
    }

    // Keep legacy clients' unpaginated history responses bounded.
    const DEFAULT_UNPAGINATED_CAP = 500;
    const settlements = await settlementsQuery(filter)
      .limit(DEFAULT_UNPAGINATED_CAP)
      .lean()
      .exec();

    if (withProof) await addProofLinks(settlements, mediaOrigin(req), config.jwtSecret);
    res.json(settlements);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Get settlements error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /settlements
router.post('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const data = createSettlementSchema.parse(req.body);
    data.amount = roundMoney(data.amount);

    // Verify household exists and user is member
    const access = await checkHouseholdMember(data.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }
    const household = access.household;

    // Both people must be members, or have left with expenses here that may still need settling
    const memberIds = household.members.map(m => m.toString());
    for (const field of ['fromUserId', 'toUserId'] as const) {
      const id = data[field];
      if (!memberIds.includes(id) && !(await Expense.exists({
        householdId: data.householdId, $or: [{ paidBy: id }, { 'shares.userId': id }],
      }))) {
        return res.status(400).json({ error: `${field} must be a member of the household` });
      }
    }
    if (data.fromUserId === data.toUserId) {
      return res.status(400).json({ error: 'fromUserId and toUserId must be different' });
    }

    // Payments are recorded by the people involved, never on someone else's behalf.
    if (userId !== data.fromUserId && userId !== data.toUserId) {
      return res.status(403).json({ error: 'You can only record payments you made or received' });
    }

    if (data.forgive) {
      if (userId !== data.toUserId) {
        return res.status(403).json({ error: 'Only the person owed can forgive a debt' });
      }
      // A retry of one that already went through is answered below.
      const isRetry = !!data.clientId && !!(await Settlement.exists({ _id: data.clientId }));
      if (!isRetry) {
        const owed = (await computeBalancesWithSince(data.householdId)).find(
          (b) => b.fromUserId === data.fromUserId && b.toUserId === data.toUserId
        )?.amount ?? 0;
        if (data.amount > owed) {
          return res.status(409).json({ error: 'This debt has changed since you opened it. Please check the new balance.' });
        }
      }
    }

    // A retry of a payment that already went through adds no photo.
    const addsPhoto = !!data.proofImageUrl &&
      !(data.clientId && (await Settlement.exists({ _id: data.clientId })));
    const photo = addsPhoto ? await takeQuota(photoLimits(userId, household._id.toString())) : null;
    if (photo && !photo.ok) {
      return res.status(429).json({ error: 'The photo limit is reached. Save the payment without a photo, or try again tomorrow.' });
    }

    // Create settlement
    let settlement = new Settlement({
      ...(data.clientId ? { _id: data.clientId } : {}),
      householdId: data.householdId,
      fromUserId: data.fromUserId,
      toUserId: data.toUserId,
      amount: data.amount,
      method: data.method,
      note: data.note,
      date: new Date(data.date),
      proofImageUrl: data.proofImageUrl,
    });
    let status = 201;
    try {
      await settlement.save();
    } catch (error) {
      await photo?.refund();
      if (!data.clientId || (error as { code?: number }).code !== 11000) throw error;
      // A retry of a request that already went through: return the original record.
      const existing = await Settlement.findOne({
        _id: data.clientId,
        householdId: data.householdId,
        fromUserId: data.fromUserId,
        toUserId: data.toUserId,
        amount: data.amount,
      }).select('-proofImageUrl');
      if (!existing) {
        return res.status(409).json({ error: 'This payment was already recorded with different details' });
      }
      settlement = existing;
      status = 200;
    }

    if (status === 201) {
      runInBackground(notificationService.notifySettlementAdded(
        userId, data.fromUserId, data.toUserId, data.amount,
        data.householdId, household.name, household.currency
      ), 'Notification');
    }

    const [populated, proofLinks] = await Promise.all([
      settlement.populate([
        { path: 'fromUserId', select: USER_SUMMARY_SELECT },
        { path: 'toUserId', select: USER_SUMMARY_SELECT },
      ]),
      addProofLinks([{ _id: settlement._id, proofImageUrl: undefined as string | undefined }],
        mediaOrigin(req), config.jwtSecret),
    ]);
    const result = populated.toObject();
    delete result.proofImageUrl;
    if (proofLinks[0].proofImageUrl) result.proofImageUrl = proofLinks[0].proofImageUrl;
    res.status(status).json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Create settlement error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
