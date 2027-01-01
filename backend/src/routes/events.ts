import express, { Request, Response } from 'express';
import { z } from 'zod';
import { Event } from '../models/Event';
import { Household } from '../models/Household';
import { User } from '../models/User';
import { authMiddleware } from '../middleware/auth';
import { eventsQuery, getEventsPage } from '../utils/householdReads';
import { checkHouseholdMember } from '../utils/householdAccess';
import { notificationService } from '../services/notificationService';
import { runInBackground } from '../utils/background';
import { isoDateSchema, objectIdSchema, optionalMultilineString, trimmedString } from '../utils/validation';
import { USER_SUMMARY_SELECT } from '../utils/mediaLinks';

const router = express.Router();

const createEventSchema = z.object({
  householdId: objectIdSchema,
  title: trimmedString(1, 120),
  description: optionalMultilineString(2000),
  type: z.enum(['bill', 'cleaning', 'social', 'meal', 'meeting', 'maintenance', 'shopping', 'trip', 'birthday', 'reminder', 'other']),
  date: isoDateSchema,
  endDate: isoDateSchema.optional(),
});

const householdParamsSchema = z.object({
  householdId: objectIdSchema,
});

const eventIdParamsSchema = z.object({
  id: objectIdSchema,
});

const eventsListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).optional(),
  skip: z.coerce.number().int().min(0).max(100000).optional(),
  upcoming: z.enum(['0', '1', 'true', 'false']).optional(),
});

// GET /events/household/:householdId
router.get('/household/:householdId', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { householdId } = householdParamsSchema.parse(req.params);
    const query = eventsListQuerySchema.safeParse(req.query);
    if (!query.success) {
      return res.status(400).json({ error: 'Invalid query', details: query.error.flatten() });
    }

    const access = await checkHouseholdMember(householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const { limit, skip, upcoming } = query.data;
    const upcomingOnly = upcoming === '1' || upcoming === 'true';
    if (limit !== undefined) {
      res.json(await getEventsPage(householdId, upcomingOnly, limit, skip ?? 0));
      return;
    }
    const { query: base } = eventsQuery(householdId, upcomingOnly);
    res.json(await base.limit(500).lean().exec());
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Get events error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /events
router.post('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const data = createEventSchema.parse(req.body);
    if (data.endDate && data.endDate < data.date) {
      return res.status(400).json({ error: "The event can't end before it starts" });
    }

    // Verify household exists and user is member
    const access = await checkHouseholdMember(data.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }
    const household = access.household;

    // Create event
    const event = new Event({
      householdId: data.householdId,
      title: data.title,
      description: data.description,
      type: data.type,
      date: new Date(data.date),
      endDate: data.endDate ? new Date(data.endDate) : undefined,
      createdBy: userId,
    });
    await event.save();

    const [, creator] = await Promise.all([
      event.populate('createdBy', USER_SUMMARY_SELECT),
      User.findById(userId).select('name').lean(),
    ]);

    // Send notification to household members
    if (creator) {
      runInBackground(
      notificationService.notifyEventAdded(
        household.members.map(m => m.toString()),
        userId,
        creator.name,
        data.title,
        new Date(data.date),
        data.householdId,
        household.name,
        event._id.toString()
      ),
      'Notification'
    );
    }

    res.status(201).json(event);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Create event error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /events/:id (creator only)
router.put('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = eventIdParamsSchema.parse(req.params);
    const event = await Event.findById(id);
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    // Only creator can edit
    if (event.createdBy?.toString() !== userId) {
      return res.status(403).json({ error: 'Only the creator can edit this event' });
    }

    // Someone who has left no longer has a say in the household's calendar
    const access = await checkHouseholdMember(event.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const data = createEventSchema.parse(req.body);
    if (data.endDate && data.endDate < data.date) {
      return res.status(400).json({ error: "The event can't end before it starts" });
    }

    // Update the event
    event.title = data.title;
    event.description = data.description;
    event.type = data.type;
    event.date = new Date(data.date);
    event.endDate = data.endDate ? new Date(data.endDate) : undefined;
    await event.save();

    const [, household, updater] = await Promise.all([
      event.populate('createdBy', USER_SUMMARY_SELECT),
      Household.findById(event.householdId).select('members name').lean(),
      User.findById(userId).select('name').lean(),
    ]);

    // Send notification to household members
    if (household && updater) {
      runInBackground(
      notificationService.notifyEventUpdated(
        household.members.map(m => m.toString()),
        userId,
        updater.name,
        data.title,
        event.date,
        event.householdId.toString(),
        household.name,
        event._id.toString()
      ),
      'Notification'
    );
    }

    res.json(event);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Update event error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /events/:id (creator only)
router.delete('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = eventIdParamsSchema.parse(req.params);
    const event = await Event.findById(id);
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    // Only creator can delete
    if (event.createdBy?.toString() !== userId) {
      return res.status(403).json({ error: 'Only the creator can delete this event' });
    }

    // Someone who has left no longer has a say in the household's calendar
    const access = await checkHouseholdMember(event.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    await Event.deleteOne({ _id: event._id });

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.issues });
    }
    console.error('Delete event error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

