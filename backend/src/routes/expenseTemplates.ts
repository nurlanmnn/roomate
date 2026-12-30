import express, { Request, Response } from 'express';
import { z } from 'zod';
import { ExpenseTemplate, IExpenseTemplate } from '../models/ExpenseTemplate';
import { Household } from '../models/Household';
import { authMiddleware } from '../middleware/auth';
import { checkHouseholdMember } from '../utils/householdAccess';
import mongoose from 'mongoose';
import { objectIdSchema, optionalTrimmedString, trimmedString } from '../utils/validation';
import { USER_SUMMARY_SELECT } from '../utils/mediaLinks';

const router = express.Router();

const expenseTemplateShareSchema = z.object({
  userId: objectIdSchema,
  amount: z.number().min(0).max(1e10).optional(),
});

const createExpenseTemplateSchema = z.object({
  householdId: objectIdSchema.optional(),
  name: trimmedString(1, 120),
  description: optionalTrimmedString(2000),
  category: optionalTrimmedString(80),
  splitMethod: z.enum(['even', 'manual']),
  defaultParticipants: z.array(objectIdSchema).min(1).max(100),
  defaultShares: z.array(expenseTemplateShareSchema).max(100).optional(),
});

const updateExpenseTemplateSchema = createExpenseTemplateSchema.partial().extend({
  name: trimmedString(1, 120).optional(),
});

const templateIdParamsSchema = z.object({
  id: objectIdSchema,
});

const templateQuerySchema = z.object({
  householdId: objectIdSchema.optional(),
});

/** A household's templates are for its current members; any other template is its creator's alone. */
const checkTemplateAccess = async (template: IExpenseTemplate, userId: string) => {
  if (template.householdId) return checkHouseholdMember(template.householdId, userId);
  return template.userId.toString() === userId
    ? { ok: true as const }
    : { ok: false as const, status: 403, error: 'Access denied' };
};

// GET /expense-templates - Get all templates for user (household-specific and user-specific)
router.get('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { householdId } = templateQuerySchema.parse(req.query);

    // Templates of a household the user has left stay behind with that household
    let households: unknown[];
    if (householdId) {
      const access = await checkHouseholdMember(householdId, userId);
      if (!access.ok) {
        return res.status(access.status).json({ error: access.error });
      }
      households = [householdId];
    } else {
      households = (await Household.find({ members: userId }).select('_id').lean()).map((h) => h._id);
    }

    const templates = await ExpenseTemplate.find({
      $or: [
        { userId, householdId: null },
        { householdId: { $in: households as string[] } },
      ],
    })
      .populate('defaultParticipants', USER_SUMMARY_SELECT)
      .sort({ updatedAt: -1 })
      .lean();

    res.json(templates);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.issues });
    }
    console.error('Get expense templates error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /expense-templates/:id
router.get('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = templateIdParamsSchema.parse(req.params);
    const template = await ExpenseTemplate.findById(id)
      .populate('defaultParticipants', USER_SUMMARY_SELECT);

    if (!template) {
      return res.status(404).json({ error: 'Template not found' });
    }

    const access = await checkTemplateAccess(template, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    res.json(template);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.issues });
    }
    console.error('Get expense template error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /expense-templates
router.post('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const data = createExpenseTemplateSchema.parse(req.body);

    // Validate household access if householdId is provided
    if (data.householdId) {
      const household = await Household.findById(data.householdId);
      if (!household) {
        return res.status(404).json({ error: 'Household not found' });
      }

      const userIdObjectId = new mongoose.Types.ObjectId(userId);
      if (!household.members.some(m => m.equals(userIdObjectId))) {
        return res.status(403).json({ error: 'Access denied' });
      }

      // Validate participants are household members
      const memberIds = household.members.map(m => m.toString());
      for (const participantId of data.defaultParticipants) {
        if (!memberIds.includes(participantId)) {
          return res.status(400).json({ error: `User ${participantId} is not a member of this household` });
        }
      }
    }

    // Without a household there is no one else whose details this template may show.
    if (!data.householdId && data.defaultParticipants.some((id) => id !== userId)) {
      return res.status(400).json({ error: 'A template with other people needs a household' });
    }

    // Validate shares if manual split
    if (data.splitMethod === 'manual' && data.defaultShares) {
      if (data.defaultShares.length !== data.defaultParticipants.length) {
        return res.status(400).json({ error: 'Number of shares must match number of participants' });
      }

      const shareUserIds = data.defaultShares.map(s => s.userId);
      for (const shareUserId of shareUserIds) {
        if (!data.defaultParticipants.includes(shareUserId)) {
          return res.status(400).json({ error: 'All share userIds must be in participants' });
        }
      }
    }

    const template = new ExpenseTemplate({
      ...data,
      userId,
      householdId: data.householdId || undefined,
    });

    await template.save();
    await template.populate('defaultParticipants', USER_SUMMARY_SELECT);

    res.status(201).json(template);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.issues });
    }
    console.error('Create expense template error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /expense-templates/:id
router.patch('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = templateIdParamsSchema.parse(req.params);
    const template = await ExpenseTemplate.findById(id);
    if (!template) {
      return res.status(404).json({ error: 'Template not found' });
    }

    // Only the creator can update, and only while still in the household
    const access = await checkTemplateAccess(template, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }
    if (template.userId.toString() !== userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const data = updateExpenseTemplateSchema.parse(req.body);

    // Validate the people in it against the household the template will end up in
    const currentId = template.householdId?.toString();
    const targetId = data.householdId?.toLowerCase() ?? currentId;
    const moved = targetId !== currentId;
    const participants = data.defaultParticipants ?? template.defaultParticipants.map(String);
    if (moved || data.defaultParticipants || data.defaultShares) {
      const target = targetId ? await checkHouseholdMember(targetId, userId) : null;
      if (target && !target.ok) {
        return res.status(target.status).json({ error: target.error });
      }
      const allowed = new Set(target?.ok ? target.household.members.map(String) : [userId]);
      const shareIds = data.defaultShares?.map((share) => share.userId)
        ?? (moved ? (template.defaultShares ?? []).map((share) => share.userId.toString()) : []);
      const outsider = [...(moved || data.defaultParticipants ? participants : []), ...shareIds]
        .find((id) => !allowed.has(id));
      if (outsider) {
        return res.status(400).json({ error: `User ${outsider} is not a member of this household` });
      }
    }

    // Validate shares if manual split
    if ((data.splitMethod ?? template.splitMethod) === 'manual' && data.defaultShares) {
      if (data.defaultShares.length !== participants.length) {
        return res.status(400).json({ error: 'Number of shares must match number of participants' });
      }
      if (data.defaultShares.some((share) => !participants.includes(share.userId))) {
        return res.status(400).json({ error: 'All share userIds must be in participants' });
      }
    }

    Object.assign(template, data);
    await template.save();
    await template.populate('defaultParticipants', USER_SUMMARY_SELECT);

    res.json(template);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.issues });
    }
    console.error('Update expense template error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /expense-templates/:id
router.delete('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = templateIdParamsSchema.parse(req.params);
    const template = await ExpenseTemplate.findById(id);
    if (!template) {
      return res.status(404).json({ error: 'Template not found' });
    }

    // Only the creator can delete, and only while still in the household
    const access = await checkTemplateAccess(template, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }
    if (template.userId.toString() !== userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    await template.deleteOne();
    res.json({ message: 'Template deleted' });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.issues });
    }
    console.error('Delete expense template error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

