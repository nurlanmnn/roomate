import express, { Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { ChoreRotation } from '../models/ChoreRotation';
import { authMiddleware } from '../middleware/auth';
import { checkHouseholdMember } from '../utils/householdAccess';
import { isoDateSchema, objectIdSchema, trimmedString } from '../utils/validation';
import { calendarDay, periodIndexFor, periodStartFor, rotationAnchor, serverToday } from '../utils/choreDates';
import { USER_SUMMARY_SELECT } from '../utils/mediaLinks';

const router = express.Router();

const createChoreSchema = z.object({
  householdId: objectIdSchema,
  name: trimmedString(1, 100),
  rotationOrder: z.array(objectIdSchema).min(1), // user IDs
  frequency: z.enum(['weekly', 'biweekly']),
  startDate: isoDateSchema,
});

const updateChoreSchema = z.object({
  name: trimmedString(1, 100).optional(),
  rotationOrder: z.array(objectIdSchema).min(1).optional(),
  frequency: z.enum(['weekly', 'biweekly']).optional(),
  startDate: isoDateSchema.optional(),
});

const householdParamsSchema = z.object({
  householdId: objectIdSchema,
});

const choreIdParamsSchema = z.object({
  id: objectIdSchema,
});

const choresWeekQuerySchema = z.object({
  week: isoDateSchema.optional(),
});

const choresScheduleQuerySchema = z.object({
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

function getAssigneeIndexForDate(chore: { startDate: Date; frequency: string; rotationOrder: mongoose.Types.ObjectId[] }, date: Date): number {
  const order = chore.rotationOrder || [];
  return order.length === 0 ? -1 : periodIndexFor(chore, date) % order.length;
}

/** True when `completions` contains a record for the exact `periodStart` date. */
function isPeriodCompleted(completions: { periodStart: Date }[] | undefined, periodStart: Date): boolean {
  if (!completions || completions.length === 0) return false;
  const target = periodStart.getTime();
  return completions.some((c) => new Date(c.periodStart).getTime() === target);
}

function filterRotationToMembers(
  rotationOrder: mongoose.Types.ObjectId[],
  memberIds: mongoose.Types.ObjectId[]
): mongoose.Types.ObjectId[] {
  const memberSet = new Set(memberIds.map((id) => id.toString()));
  return rotationOrder.filter((id) => memberSet.has(id.toString()));
}

function validateRotationOrder(
  rotationOrder: mongoose.Types.ObjectId[],
  memberIds: mongoose.Types.ObjectId[]
): string | null {
  if (rotationOrder.length < 1) return 'Rotation must include at least one member';
  const memberSet = new Set(memberIds.map((id) => id.toString()));
  for (const id of rotationOrder) {
    if (!memberSet.has(id.toString())) return 'Rotation includes a user who is not in this household';
  }
  return null;
}

// GET /chores/household/:householdId — list chores with current assignee for "this week"
router.get('/household/:householdId', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const { householdId } = householdParamsSchema.parse(req.params);
    const { week } = choresWeekQuerySchema.parse(req.query);
    const access = await checkHouseholdMember(householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const chores = await ChoreRotation.find({ householdId })
      .populate('rotationOrder', USER_SUMMARY_SELECT)
      .sort({ createdAt: 1 })
      .lean();

    const refDate = week ? calendarDay(week) : serverToday();
    const memberIds = access.household.members;

    const list = chores.map((chore) => mapChoreToListItem(chore, refDate, memberIds));

    res.json(list);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Get chores error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /chores/household/:householdId/schedule — assignments for a date range (for calendar)
router.get('/household/:householdId/schedule', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const { householdId } = householdParamsSchema.parse(req.params);
    const { from, to } = choresScheduleQuerySchema.parse(req.query);
    const access = await checkHouseholdMember(householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const fromDate = from ? calendarDay(from) : serverToday();
    const toDate = to ? calendarDay(to) : new Date(fromDate.getTime() + 28 * 24 * 60 * 60 * 1000);
    const fromTime = fromDate.getTime();
    const toTime = toDate.getTime();
    const msPerDay = 24 * 60 * 60 * 1000;

    const chores = await ChoreRotation.find({ householdId })
      .populate('rotationOrder', USER_SUMMARY_SELECT)
      .sort({ createdAt: 1 })
      .lean();

    const memberIds = new Set(access.household.members.map(String));
    const assignments: { choreId: string; choreName: string; assigneeId: string; assigneeName: string; periodStart: string; periodEnd: string }[] = [];

    for (const chore of chores) {
      const order = (chore.rotationOrder as unknown as PopulatedRotationMember[])
        .filter((u) => memberIds.has(u._id.toString()));
      if (order.length === 0) continue;
      const pDays = chore.frequency === 'biweekly' ? 14 : 7;
      const start = rotationAnchor(chore.startDate);
      const startTime = start.getTime();
      // periodIndex such that period overlaps [from, to]
      let periodIndex = Math.floor((fromTime - startTime) / msPerDay / pDays);
      if (periodIndex < 0) periodIndex = 0;
      for (;;) {
        const periodStart = new Date(startTime + periodIndex * pDays * msPerDay);
        const periodEnd = new Date(periodStart.getTime() + pDays * msPerDay);
        if (periodStart.getTime() > toTime) break;
        const index = ((periodIndex % order.length) + order.length) % order.length;
        const defaultAssignee = order[index];
        const override = findOverrideForPeriod(chore.periodOverrides, periodStart);
        const assignee = override
          ? order.find((u) => u._id.toString() === override.assigneeId.toString()) ?? defaultAssignee
          : defaultAssignee;
        assignments.push({
          choreId: chore._id.toString(),
          choreName: chore.name,
          assigneeId: assignee._id.toString(),
          assigneeName: assignee.name,
          periodStart: periodStart.toISOString().slice(0, 10),
          periodEnd: periodEnd.toISOString().slice(0, 10),
        });
        periodIndex++;
      }
    }

    res.json(assignments);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Get schedule error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /chores
router.post('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const data = createChoreSchema.parse(req.body);

    const access = await checkHouseholdMember(data.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const rotationOrder = data.rotationOrder.map((id) => new mongoose.Types.ObjectId(id));
    const rotationError = validateRotationOrder(rotationOrder, access.household.members);
    if (rotationError) {
      return res.status(400).json({ error: rotationError });
    }

    const startDate = calendarDay(data.startDate);

    const chore = new ChoreRotation({
      householdId: data.householdId,
      name: data.name.trim(),
      rotationOrder,
      frequency: data.frequency,
      startDate,
    });
    await chore.save();
    await chore.populate('rotationOrder', USER_SUMMARY_SELECT);

    res.status(201).json(chore);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Create chore error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /chores/:id
router.patch('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const { id } = choreIdParamsSchema.parse(req.params);
    const chore = await ChoreRotation.findById(id);
    if (!chore) return res.status(404).json({ error: 'Chore not found' });

    const access = await checkHouseholdMember(chore.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const data = updateChoreSchema.parse(req.body);
    if (data.name !== undefined) chore.name = data.name.trim();
    if (data.rotationOrder !== undefined) {
      const rotationOrder = data.rotationOrder.map((id) => new mongoose.Types.ObjectId(id));
      const rotationError = validateRotationOrder(rotationOrder, access.household.members);
      if (rotationError) {
        return res.status(400).json({ error: rotationError });
      }
      chore.rotationOrder = rotationOrder;
    }
    if (data.frequency !== undefined) chore.frequency = data.frequency;
    if (data.startDate !== undefined) {
      chore.startDate = calendarDay(data.startDate);
    }
    await chore.save();
    await chore.populate('rotationOrder', USER_SUMMARY_SELECT);

    res.json(chore);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Update chore error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

const completeBodySchema = z.object({
  /** Optional — if omitted, server uses the current period relative to "now". */
  periodStart: isoDateSchema.optional(),
});

const overrideBodySchema = z.object({
  periodStart: isoDateSchema,
  assigneeId: objectIdSchema,
});

type PopulatedRotationMember = {
  _id: mongoose.Types.ObjectId;
  name: string;
  email?: string;
  avatarVersion?: string;
};

function findOverrideForPeriod(
  periodOverrides: { periodStart: Date; assigneeId: mongoose.Types.ObjectId }[] | undefined,
  periodStart: Date
): { periodStart: Date; assigneeId: mongoose.Types.ObjectId } | null {
  if (!periodOverrides || periodOverrides.length === 0) return null;
  const target = periodStart.getTime();
  return (
    periodOverrides.find((o) => new Date(o.periodStart).getTime() === target) ?? null
  );
}

/** Resolve assignee for a date, applying period overrides when present. */
function resolveAssigneeForPeriod(
  chore: {
    startDate: Date;
    frequency: string;
    rotationOrder: mongoose.Types.ObjectId[];
    periodOverrides?: { periodStart: Date; assigneeId: mongoose.Types.ObjectId }[];
  },
  refDate: Date,
  populatedOrder: PopulatedRotationMember[]
): PopulatedRotationMember | null {
  const periodStart = periodStartFor(
    { startDate: chore.startDate, frequency: chore.frequency },
    refDate
  );
  const override = findOverrideForPeriod(chore.periodOverrides, periodStart);
  if (override) {
    const member = populatedOrder.find(
      (u) => u._id.toString() === override.assigneeId.toString()
    );
    // Falls back to the normal turn if that person has since left.
    if (member) return member;
  }
  const index =
    chore.rotationOrder.length > 0
      ? getAssigneeIndexForDate(
          { startDate: chore.startDate, frequency: chore.frequency, rotationOrder: chore.rotationOrder },
          refDate
        )
      : -1;
  return index >= 0 && index < populatedOrder.length ? populatedOrder[index] : null;
}

function mapChoreToListItem(
  chore: {
    _id: mongoose.Types.ObjectId;
    householdId: mongoose.Types.ObjectId;
    name: string;
    frequency: string;
    startDate: Date;
    createdAt: Date;
    completions?: { periodStart: Date; completedBy?: mongoose.Types.ObjectId; completedAt?: Date }[];
    periodOverrides?: { periodStart: Date; assigneeId: mongoose.Types.ObjectId; createdBy: mongoose.Types.ObjectId }[];
    rotationOrder: unknown;
  },
  refDate: Date,
  memberIds: mongoose.Types.ObjectId[]
) {
  const populatedOrder = chore.rotationOrder as unknown as PopulatedRotationMember[];
  const allIds = populatedOrder.map((u) => u._id);
  const filteredIds = filterRotationToMembers(allIds, memberIds);
  const filteredIdSet = new Set(filteredIds.map((id) => id.toString()));
  const rotationOrder = populatedOrder.filter((u) => filteredIdSet.has(u._id.toString()));
  const assignee = resolveAssigneeForPeriod(
    {
      startDate: chore.startDate,
      frequency: chore.frequency,
      rotationOrder: filteredIds,
      periodOverrides: chore.periodOverrides,
    },
    refDate,
    rotationOrder
  );
  const currentPeriodStart = periodStartFor(
    { startDate: chore.startDate, frequency: chore.frequency },
    refDate
  );
  const completions = chore.completions ?? [];
  const periodOverrides = chore.periodOverrides ?? [];
  return {
    _id: chore._id,
    householdId: chore.householdId,
    name: chore.name,
    rotationOrder: rotationOrder.map((u) => ({
      _id: u._id,
      name: u.name,
      email: u.email,
      avatarVersion: u.avatarVersion,
    })),
    frequency: chore.frequency,
    startDate: chore.startDate,
    createdAt: chore.createdAt,
    currentAssignee: assignee ? { _id: assignee._id, name: assignee.name } : null,
    currentPeriodStart: currentPeriodStart.toISOString(),
    currentPeriodCompleted: isPeriodCompleted(completions, currentPeriodStart),
    completions: completions.map((c) => ({
      periodStart: new Date(c.periodStart).toISOString(),
      completedBy: c.completedBy?.toString(),
      completedAt: c.completedAt ? new Date(c.completedAt).toISOString() : null,
    })),
    periodOverrides: periodOverrides.map((o) => ({
      periodStart: new Date(o.periodStart).toISOString(),
      assigneeId: o.assigneeId.toString(),
      createdBy: o.createdBy.toString(),
    })),
  };
}

/** Shared handler body for complete / uncomplete endpoints. */
async function toggleChoreCompletion(
  req: Request,
  res: Response,
  action: 'complete' | 'uncomplete'
) {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const { id } = choreIdParamsSchema.parse(req.params);
    const { periodStart: periodStartInput } = completeBodySchema.parse(req.body ?? {});

    const chore = await ChoreRotation.findById(id);
    if (!chore) return res.status(404).json({ error: 'Chore not found' });

    const access = await checkHouseholdMember(chore.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }
    const userIdObj = new mongoose.Types.ObjectId(userId);

    const refDate = periodStartInput ? calendarDay(periodStartInput) : serverToday();
    const periodStart = periodStartFor(
      { startDate: chore.startDate, frequency: chore.frequency },
      refDate
    );
    const periodTime = periodStart.getTime();

    if (action === 'complete') {
      const already = (chore.completions ?? []).some(
        (c) => new Date(c.periodStart).getTime() === periodTime
      );
      if (!already) {
        chore.completions.push({
          periodStart,
          completedBy: userIdObj,
          completedAt: new Date(),
        });
      }
    } else {
      chore.completions = (chore.completions ?? []).filter(
        (c) => new Date(c.periodStart).getTime() !== periodTime
      ) as typeof chore.completions;
    }

    await chore.save();
    await chore.populate('rotationOrder', USER_SUMMARY_SELECT);

    res.json(mapChoreToListItem(chore, serverToday(), access.household.members));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error(`${action} chore error:`, error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

// POST /chores/:id/complete — mark the current (or given) period as done
router.post('/:id/complete', authMiddleware, (req, res) => toggleChoreCompletion(req, res, 'complete'));

// POST /chores/:id/uncomplete — unmark the current (or given) period
router.post('/:id/uncomplete', authMiddleware, (req, res) => toggleChoreCompletion(req, res, 'uncomplete'));

// POST /chores/:id/override — swap assignee for a specific period
router.post('/:id/override', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const { id } = choreIdParamsSchema.parse(req.params);
    const { periodStart: periodStartInput, assigneeId } = overrideBodySchema.parse(req.body);

    const chore = await ChoreRotation.findById(id);
    if (!chore) return res.status(404).json({ error: 'Chore not found' });

    const access = await checkHouseholdMember(chore.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const assigneeIdObj = new mongoose.Types.ObjectId(assigneeId);
    const memberSet = new Set(access.household.members.map((m) => m.toString()));
    if (!memberSet.has(assigneeId)) {
      return res.status(400).json({ error: 'Assignee is not a member of this household' });
    }
    if (!chore.rotationOrder.some((m) => m.toString() === assigneeId)) {
      return res.status(400).json({ error: 'Assignee is not part of this chore rotation' });
    }

    const periodStart = periodStartFor(
      { startDate: chore.startDate, frequency: chore.frequency },
      calendarDay(periodStartInput)
    );
    const periodTime = periodStart.getTime();

    const overrides = chore.periodOverrides ?? [];
    const existingIdx = overrides.findIndex(
      (o) => new Date(o.periodStart).getTime() === periodTime
    );
    const entry = {
      periodStart,
      assigneeId: assigneeIdObj,
      createdBy: new mongoose.Types.ObjectId(userId),
    };
    if (existingIdx >= 0) {
      overrides[existingIdx] = entry;
    } else {
      overrides.push(entry);
    }
    chore.periodOverrides = overrides;

    await chore.save();
    await chore.populate('rotationOrder', USER_SUMMARY_SELECT);

    res.json(mapChoreToListItem(chore, serverToday(), access.household.members));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Override chore error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /chores/:id/override — remove assignee override for a period
router.delete('/:id/override', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const { id } = choreIdParamsSchema.parse(req.params);
    const { periodStart: periodStartInput } = overrideBodySchema.pick({ periodStart: true }).parse(req.body);

    const chore = await ChoreRotation.findById(id);
    if (!chore) return res.status(404).json({ error: 'Chore not found' });

    const access = await checkHouseholdMember(chore.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const periodStart = periodStartFor(
      { startDate: chore.startDate, frequency: chore.frequency },
      calendarDay(periodStartInput)
    );
    const periodTime = periodStart.getTime();

    chore.periodOverrides = (chore.periodOverrides ?? []).filter(
      (o) => new Date(o.periodStart).getTime() !== periodTime
    ) as typeof chore.periodOverrides;

    await chore.save();
    await chore.populate('rotationOrder', USER_SUMMARY_SELECT);

    res.json(mapChoreToListItem(chore, serverToday(), access.household.members));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Clear override chore error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /chores/:id
router.delete('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const { id } = choreIdParamsSchema.parse(req.params);
    const chore = await ChoreRotation.findById(id);
    if (!chore) return res.status(404).json({ error: 'Chore not found' });

    const access = await checkHouseholdMember(chore.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    await ChoreRotation.deleteOne({ _id: chore._id });
    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Delete chore error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
