import express, { Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { ShoppingItem } from '../models/ShoppingItem';
import { ShoppingList } from '../models/ShoppingList';
import { authMiddleware } from '../middleware/auth';
import { getShoppingStats, getShoppingLists, getShoppingPage, shoppingItemsQuery } from '../utils/householdReads';
import { checkHouseholdMember } from '../utils/householdAccess';
import { booleanQuerySchema, objectIdSchema, optionalTrimmedString, trimmedString } from '../utils/validation';
import { USER_SUMMARY_SELECT } from '../utils/mediaLinks';

const router = express.Router();

// ========== SCHEMAS ==========
const createShoppingListSchema = z.object({
  householdId: objectIdSchema,
  name: trimmedString(1, 120),
});

const updateShoppingListSchema = z.object({
  name: trimmedString(1, 120),
});

const householdParamsSchema = z.object({
  householdId: objectIdSchema,
});

const itemIdParamsSchema = z.object({
  id: objectIdSchema,
});

const listIdParamsSchema = z.object({
  id: objectIdSchema,
});

const listItemsParamsSchema = z.object({
  listId: objectIdSchema,
});

const listItemsQuerySchema = z.object({
  completed: booleanQuerySchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  skip: z.coerce.number().int().min(0).max(100000).optional(),
});

// GET /shopping/household/:householdId/item-stats — counts only (home dashboard)
router.get('/household/:householdId/item-stats', authMiddleware, async (req: Request, res: Response) => {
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

    res.json(await getShoppingStats(householdId));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Get shopping item stats error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

const overviewQuerySchema = z.object({
  listId: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(5),
});

router.get('/household/:householdId/overview', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { householdId } = householdParamsSchema.parse(req.params);
    const { listId, limit } = overviewQuerySchema.parse(req.query);
    const access = await checkHouseholdMember(householdId, req.user!.userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const lists = await getShoppingLists(householdId);
    const selectedListId = lists.find((list) => list._id.toString() === listId?.toLowerCase())?._id.toString()
      ?? lists[0]?._id.toString() ?? null;
    const [active, completed] = selectedListId ? await Promise.all([
      getShoppingPage(selectedListId, false, limit),
      getShoppingPage(selectedListId, true, limit),
    ]) : [{ items: [], total: 0 }, { items: [], total: 0 }];
    res.json({ lists, selectedListId, active, completed });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Get shopping overview error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ========== SHOPPING LISTS ROUTES ==========

// GET /shopping/lists/household/:householdId
router.get('/lists/household/:householdId', authMiddleware, async (req: Request, res: Response) => {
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

    res.json(await getShoppingLists(householdId));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Get shopping lists error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /shopping/lists
router.post('/lists', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const data = createShoppingListSchema.parse(req.body);

    // Verify household exists and user is member
    const access = await checkHouseholdMember(data.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    const userIdObjectId = new mongoose.Types.ObjectId(userId);

    // Create list
    const list = new ShoppingList({
      householdId: new mongoose.Types.ObjectId(data.householdId),
      name: data.name.trim(),
      createdBy: userIdObjectId,
    });
    await list.save();

    await list.populate('createdBy', USER_SUMMARY_SELECT);

    res.status(201).json(list);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Create shopping list error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    res.status(500).json({ error: 'Internal server error', details: errorMessage });
  }
});

// PATCH /shopping/lists/:id
router.patch('/lists/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const data = updateShoppingListSchema.parse(req.body);

    const { id } = listIdParamsSchema.parse(req.params);
    const list = await ShoppingList.findById(id);
    if (!list) {
      return res.status(404).json({ error: 'Shopping list not found' });
    }

    // Verify user is member of household
    const access = await checkHouseholdMember(list.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    list.name = data.name.trim();
    await list.save();

    await list.populate('createdBy', USER_SUMMARY_SELECT);

    res.json(list);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Update shopping list error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /shopping/lists/:id
router.delete('/lists/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = listIdParamsSchema.parse(req.params);
    const list = await ShoppingList.findById(id);
    if (!list) {
      return res.status(404).json({ error: 'Shopping list not found' });
    }

    // Verify user is member of household
    const access = await checkHouseholdMember(list.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    // Delete all items in the list
    await ShoppingItem.deleteMany({ listId: list._id });
    
    // Delete the list
    await ShoppingList.deleteOne({ _id: list._id });

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Delete shopping list error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ========== SHOPPING ITEMS ROUTES ==========

const createShoppingItemSchema = z.object({
  householdId: objectIdSchema,
  listId: objectIdSchema,
  name: trimmedString(1, 120),
  quantity: z.union([
    z.number().int().positive(),
    z.string().transform((val) => {
      if (!val || val.trim() === '') return undefined;
      const num = parseInt(val, 10);
      return isNaN(num) ? undefined : num;
    }),
  ]).optional(),
  weight: z.union([
    z.number().int().positive(),
    z.string().transform((val) => {
      if (!val || val.trim() === '') return undefined;
      const num = parseInt(val, 10);
      return isNaN(num) ? undefined : num;
    }),
  ]).optional(),
  weightUnit: z.enum(['lbs', 'kg', 'g', 'oz', 'liter', 'ml', 'fl oz', 'cup', 'pint', 'quart', 'gallon']).optional(),
  category: optionalTrimmedString(80),
  isShared: z.boolean().default(true),
  ownerId: z
    .string()
    .transform((val) => {
      const trimmed = val?.trim();
      return trimmed ? trimmed : undefined;
    })
    .pipe(objectIdSchema.optional())
    .optional(),
});

const updateShoppingItemSchema = z.object({
  name: trimmedString(1, 120).optional(),
  quantity: z.union([
    z.number().int().positive(),
    z.string().transform((val) => {
      if (!val || val.trim() === '') return undefined;
      const num = parseInt(val, 10);
      if (isNaN(num) || num <= 0) return undefined;
      return num;
    }),
    z.undefined(),
  ]).optional(),
  weight: z.union([
    z.number().positive(),
    z.string().transform((val) => {
      if (!val || val.trim() === '') return undefined;
      // Reject strings that look like weight units
      const weightUnits = ['lbs', 'kg', 'g', 'oz', 'liter', 'ml', 'fl oz', 'cup', 'pint', 'quart', 'gallon', 'k'];
      if (weightUnits.includes(val.toLowerCase().trim())) {
        return undefined;
      }
      // Try parsing as float (for decimal weights like 1.5)
      const num = parseFloat(val);
      if (isNaN(num) || num <= 0) return undefined;
      return num;
    }),
    z.undefined(),
  ]).optional().refine((val) => {
    // Final check: ensure value is either undefined or a valid positive number
    return val === undefined || (typeof val === 'number' && !isNaN(val) && val > 0);
  }, { message: 'Weight must be a positive number' }),
  weightUnit: z.enum(['lbs', 'kg', 'g', 'oz', 'liter', 'ml', 'fl oz', 'cup', 'pint', 'quart', 'gallon']).optional().or(z.undefined()),
  category: optionalTrimmedString(80),
  isShared: z.boolean().optional(),
  ownerId: z
    .string()
    .transform((val) => {
      const trimmed = val?.trim();
      return trimmed ? trimmed : undefined;
    })
    .pipe(objectIdSchema.optional())
    .optional(),
  completed: z.boolean().optional(),
});

// GET /shopping/items/list/:listId
router.get('/items/list/:listId', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { listId } = listItemsParamsSchema.parse(req.params);
    const queryParsed = listItemsQuerySchema.safeParse(req.query);
    if (!queryParsed.success) {
      return res.status(400).json({ error: 'Invalid query', details: queryParsed.error.flatten() });
    }
    const { completed, limit, skip } = queryParsed.data;
    const list = await ShoppingList.findById(listId).select('householdId').lean();
    if (!list) {
      return res.status(404).json({ error: 'Shopping list not found' });
    }

    // Verify user is member of household
    const access = await checkHouseholdMember(list.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    if (limit !== undefined) {
      res.json(await getShoppingPage(listId, completed, limit, skip ?? 0));
      return;
    }
    const { query } = shoppingItemsQuery(listId, completed);
    res.json(await query.limit(500).lean().exec());
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Get shopping items error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /shopping
router.post('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const data = createShoppingItemSchema.parse(req.body);

    // Verify list exists
    const [list, access] = await Promise.all([
      ShoppingList.findById(data.listId).select('householdId').lean(),
      checkHouseholdMember(data.householdId, userId),
    ]);
    if (!list) {
      return res.status(404).json({ error: 'Shopping list not found' });
    }

    // Verify household exists and user is member
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    // Verify list belongs to household
    if (list.householdId.toString() !== data.householdId) {
      return res.status(400).json({ error: 'Shopping list does not belong to this household' });
    }

    // If not shared, require ownerId
    if (!data.isShared && !data.ownerId) {
      return res.status(400).json({ error: 'ownerId is required when isShared is false' });
    }

    // Create item
    const item = new ShoppingItem({
      householdId: new mongoose.Types.ObjectId(data.householdId),
      listId: new mongoose.Types.ObjectId(data.listId),
      name: data.name,
      quantity: data.quantity,
      weight: data.weight,
      weightUnit: data.weightUnit,
      category: data.category,
      isShared: data.isShared,
      ownerId: data.ownerId ? new mongoose.Types.ObjectId(data.ownerId) : undefined,
      addedBy: userId,
      completed: false,
    });
    await item.save();

    await item.populate([
      { path: 'addedBy', select: USER_SUMMARY_SELECT },
      { path: 'ownerId', select: USER_SUMMARY_SELECT },
    ]);

    res.status(201).json(item);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Create shopping item error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /shopping/:id
router.patch('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const data = updateShoppingItemSchema.parse(req.body);

    // Additional validation: ensure weight is never a string that looks like a unit
    if (data.weight !== undefined) {
      // Ensure weight is a valid number
      if (typeof data.weight !== 'number' || isNaN(data.weight) || data.weight <= 0) {
        data.weight = undefined;
      }
    }

    const { id } = itemIdParamsSchema.parse(req.params);
    const item = await ShoppingItem.findById(id);
    if (!item) {
      return res.status(404).json({ error: 'Shopping item not found' });
    }

    // Verify user is member of household
    const access = await checkHouseholdMember(item.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    // Update fields
    if (data.name !== undefined) item.name = data.name;
    if (data.quantity !== undefined) {
      item.quantity = data.quantity === null || data.quantity === undefined ? undefined : data.quantity;
    }
    if (data.weight !== undefined) {
      // Ensure weight is a valid number, not a string or invalid value
      if (typeof data.weight === 'number' && !isNaN(data.weight) && data.weight > 0) {
        item.weight = data.weight;
      } else {
        // If weight is invalid, set to undefined to clear it
        item.weight = undefined;
      }
    }
    if (data.weightUnit !== undefined) {
      item.weightUnit = data.weightUnit;
    }
    if (data.category !== undefined) item.category = data.category;
    if (data.isShared !== undefined) item.isShared = data.isShared;
    if (data.ownerId !== undefined) {
      item.ownerId = data.ownerId ? new mongoose.Types.ObjectId(data.ownerId) : undefined;
    }
    if (data.completed !== undefined) item.completed = data.completed;

    await item.save();

    await item.populate([
      { path: 'addedBy', select: USER_SUMMARY_SELECT },
      { path: 'ownerId', select: USER_SUMMARY_SELECT },
    ]);

    res.json(item);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Update shopping item error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /shopping/:id
router.delete('/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { id } = itemIdParamsSchema.parse(req.params);
    const item = await ShoppingItem.findById(id);
    if (!item) {
      return res.status(404).json({ error: 'Shopping item not found' });
    }

    // Verify user is member of household
    const access = await checkHouseholdMember(item.householdId, userId);
    if (!access.ok) {
      return res.status(access.status).json({ error: access.error });
    }

    await ShoppingItem.deleteOne({ _id: item._id });

    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    console.error('Delete shopping item error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

