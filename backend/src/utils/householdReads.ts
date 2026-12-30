import { ShoppingList } from '../models/ShoppingList';
import { ShoppingItem } from '../models/ShoppingItem';
import { Event } from '../models/Event';
import { Settlement } from '../models/Settlement';
import { USER_SUMMARY_SELECT, proofUrl } from './mediaLinks';

export const getShoppingStats = async (householdId: string) => {
  const lists = await ShoppingList.find({ householdId }).select('_id').lean();
  const ids = lists.map((list) => list._id);
  if (!ids.length) return { total: 0, pending: 0 };
  const [total, pending] = await Promise.all([
    ShoppingItem.countDocuments({ listId: { $in: ids } }),
    ShoppingItem.countDocuments({ listId: { $in: ids }, completed: false }),
  ]);
  return { total, pending };
};

export const getShoppingLists = (householdId: string) =>
  ShoppingList.find({ householdId })
    .populate('createdBy', USER_SUMMARY_SELECT).sort({ createdAt: -1 }).lean().exec();

export const shoppingItemsQuery = (listId: string, completed?: boolean) => {
  const filter = { listId, ...(completed !== undefined ? { completed } : {}) };
  return {
    filter,
    query: ShoppingItem.find(filter).populate([
      { path: 'addedBy', select: USER_SUMMARY_SELECT },
      { path: 'ownerId', select: USER_SUMMARY_SELECT },
    ]).sort({ createdAt: -1 }),
  };
};

export const getShoppingPage = async (listId: string, completed: boolean | undefined, limit: number, skip = 0) => {
  const { query, filter } = shoppingItemsQuery(listId, completed);
  const [items, total] = await Promise.all([
    query.skip(skip).limit(limit).lean().exec(),
    ShoppingItem.countDocuments(filter),
  ]);
  return { items, total };
};

export const eventsQuery = (householdId: string, upcoming: boolean) => {
  const filter = { householdId, ...(upcoming ? { date: { $gte: new Date() } } : {}) };
  return {
    filter,
    query: Event.find(filter).populate('createdBy', USER_SUMMARY_SELECT).sort({ date: 1, _id: 1 }),
  };
};

export const getEventsPage = async (householdId: string, upcoming: boolean, limit: number, skip = 0) => {
  const { filter, query } = eventsQuery(householdId, upcoming);
  const [items, total] = await Promise.all([
    query.skip(skip).limit(limit).lean().exec(),
    Event.countDocuments(filter),
  ]);
  return { items, total };
};

export const settlementsQuery = (filter: Record<string, unknown>) =>
  Settlement.find(filter).select('-proofImageUrl').populate([
    { path: 'fromUserId', select: USER_SUMMARY_SELECT },
    { path: 'toUserId', select: USER_SUMMARY_SELECT },
  ]).sort({ date: -1, _id: -1 });

export const addProofLinks = async <T extends { _id: unknown; proofImageUrl?: string }>(
  items: T[], origin: string, secret: string
): Promise<T[]> => {
  if (!items.length) return items;
  const proofs = await Settlement.find({
    _id: { $in: items.map((item) => String(item._id)) },
    proofImageUrl: { $exists: true, $nin: [null, ''] },
  }).select('_id').lean();
  const ids = new Set(proofs.map((proof) => proof._id.toString()));
  for (const item of items) {
    const id = String(item._id);
    if (ids.has(id)) item.proofImageUrl = proofUrl(origin, secret, id);
  }
  return items;
};

export const getSettlementsPage = async (
  filter: Record<string, unknown>, limit: number, skip = 0,
  media?: { origin: string; secret: string }
) => {
  const [items, total] = await Promise.all([
    settlementsQuery(filter).skip(skip).limit(limit).lean().exec(),
    Settlement.countDocuments(filter),
  ]);
  if (media) await addProofLinks(items, media.origin, media.secret);
  return { items, total };
};
