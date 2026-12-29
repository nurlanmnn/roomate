import type { ShoppingItem } from '../api/shoppingApi';

/** One list as shown on screen: the newest part of each half, plus how many there are in all. */
export type ShoppingItemsPage = {
  items: ShoppingItem[];
  completedItems: ShoppingItem[];
  activeTotal: number;
  completedTotal: number;
};

export const EMPTY_PAGE: ShoppingItemsPage = { items: [], completedItems: [], activeTotal: 0, completedTotal: 0 };

const time = (item: ShoppingItem) => new Date(item.createdAt).getTime();
const without = (list: ShoppingItem[], id: string) => list.filter((entry) => entry._id !== id);

/** Newest first, the server's order. Left out when it belongs further down than what has been loaded. */
const place = (list: ShoppingItem[], item: ShoppingItem, total: number) => {
  const at = list.findIndex((entry) => time(entry) < time(item));
  if (at >= 0) return [...list.slice(0, at), item, ...list.slice(at)];
  return list.length < total ? list : [...list, item];
};

export const hasItem = (page: ShoppingItemsPage, id: string) =>
  page.items.some((entry) => entry._id === id) || page.completedItems.some((entry) => entry._id === id);

/** Change an item where it stands. A tick shows at once; `settle` moves the row afterwards. */
export const patchItem = (page: ShoppingItemsPage, id: string, patch: Partial<ShoppingItem>): ShoppingItemsPage => {
  const apply = (entry: ShoppingItem) => (entry._id === id ? { ...entry, ...patch } : entry);
  return { ...page, items: page.items.map(apply), completedItems: page.completedItems.map(apply) };
};

export const removeItem = (page: ShoppingItemsPage, id: string): ShoppingItemsPage => {
  const items = without(page.items, id);
  const completedItems = without(page.completedItems, id);
  return {
    items,
    completedItems,
    activeTotal: page.activeTotal - (page.items.length - items.length),
    completedTotal: page.completedTotal - (page.completedItems.length - completedItems.length),
  };
};

export const insertItem = (page: ShoppingItemsPage, item: ShoppingItem): ShoppingItemsPage => {
  if (hasItem(page, item._id)) return page;
  return item.completed
    ? { ...page, completedItems: place(page.completedItems, item, page.completedTotal), completedTotal: page.completedTotal + 1 }
    : { ...page, items: place(page.items, item, page.activeTotal), activeTotal: page.activeTotal + 1 };
};

/** Move every ticked or unticked item to the half it now belongs in. */
export const settle = (page: ShoppingItemsPage): ShoppingItemsPage => {
  const moved = [...page.items.filter((entry) => entry.completed), ...page.completedItems.filter((entry) => !entry.completed)];
  if (!moved.length) return page;
  return moved.reduce(insertItem, moved.reduce((next, entry) => removeItem(next, entry._id), page));
};

/** Fresh first page from the server, keeping older rows already loaded below it. */
export const withLoadedTail = (fresh: ShoppingItem[], total: number, shown: ShoppingItem[]) => {
  const last = fresh[fresh.length - 1];
  if (!last || fresh.length >= total) return fresh;
  const ids = new Set(fresh.map((entry) => entry._id));
  return [...fresh, ...shown.filter((entry) => !ids.has(entry._id) && time(entry) < time(last))].slice(0, total);
};
