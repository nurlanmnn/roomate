import { isMissingAggregateRoute } from './homeDashboardFallback';
import { invalidateCache } from '../utils/queryCache';
import { apiClient } from './apiClient';

export interface ShoppingList {
  _id: string;
  householdId: string;
  name: string;
  createdBy: { _id: string; name: string; email: string };
  createdAt: string;
}

export interface ShoppingItem {
  _id: string;
  householdId: string;
  listId: string;
  name: string;
  quantity?: number;
  weight?: number;
  weightUnit?: string;
  category?: string;
  isShared: boolean;
  ownerId?: { _id: string; name: string; email: string };
  addedBy: { _id: string; name: string; email: string };
  completed: boolean;
  createdAt: string;
}

export interface CreateShoppingListData {
  householdId: string;
  name: string;
}

export interface UpdateShoppingListData {
  name: string;
}

export type WeightUnit = 'lbs' | 'kg' | 'g' | 'oz' | 'liter' | 'ml' | 'fl oz' | 'cup' | 'pint' | 'quart' | 'gallon';

export interface CreateShoppingItemData {
  householdId: string;
  listId: string;
  name: string;
  quantity?: number;
  weight?: number;
  weightUnit?: WeightUnit;
  category?: string;
  isShared: boolean;
  ownerId?: string;
}

export interface UpdateShoppingItemData {
  name?: string;
  /** null clears the value; leaving it out keeps it. */
  quantity?: number | null;
  weight?: number | null;
  weightUnit?: WeightUnit | null;
  category?: string;
  isShared?: boolean;
  ownerId?: string;
  completed?: boolean;
}

export interface ShoppingItemStats {
  total: number;
  pending: number;
}

export interface PaginatedShoppingItems {
  items: ShoppingItem[];
  total: number;
}

export interface ShoppingOverview {
  lists: ShoppingList[];
  selectedListId: string | null;
  active: PaginatedShoppingItems;
  completed: PaginatedShoppingItems;
}

export const shoppingApi = {
  getOverview: async (householdId: string, listId?: string): Promise<ShoppingOverview> => {
    try {
      return (await apiClient.instance.get(`/shopping/household/${householdId}/overview`, {
        params: { listId, limit: 50 },
      })).data;
    } catch (error) {
      if (!isMissingAggregateRoute(error)) throw error;
      const lists = await shoppingApi.getShoppingLists(householdId);
      const selectedListId = lists.find((list) => list._id === listId)?._id ?? lists[0]?._id ?? null;
      if (!selectedListId) return { lists, selectedListId, active: { items: [], total: 0 }, completed: { items: [], total: 0 } };
      const [active, completed] = await Promise.all([
        shoppingApi.getShoppingItems(selectedListId, false, { limit: 50, skip: 0 }),
        shoppingApi.getShoppingItems(selectedListId, true, { limit: 50, skip: 0 }),
      ]);
      const page = (raw: ShoppingItem[] | PaginatedShoppingItems) => Array.isArray(raw) ? { items: raw, total: raw.length } : raw;
      return { lists, selectedListId, active: page(active), completed: page(completed) };
    }
  },
  getHouseholdItemStats: async (householdId: string): Promise<ShoppingItemStats> => {
    const response = await apiClient.instance.get(`/shopping/household/${householdId}/item-stats`);
    return response.data;
  },

  // Shopping Lists
  getShoppingLists: async (householdId: string): Promise<ShoppingList[]> => {
    const response = await apiClient.instance.get(`/shopping/lists/household/${householdId}`);
    return response.data;
  },

  createShoppingList: async (data: CreateShoppingListData): Promise<ShoppingList> => {
    const response = await apiClient.instance.post('/shopping/lists', data);
    invalidateCache('shopping:overview:');
    return response.data;
  },

  updateShoppingList: async (id: string, data: UpdateShoppingListData): Promise<ShoppingList> => {
    const response = await apiClient.instance.patch(`/shopping/lists/${id}`, data);
    invalidateCache('shopping:overview:');
    return response.data;
  },

  deleteShoppingList: async (id: string): Promise<{ success: boolean }> => {
    const response = await apiClient.instance.delete(`/shopping/lists/${id}`);
    invalidateCache('shopping:overview:');
    return response.data;
  },

  // Shopping Items
  getShoppingItems: async (
    listId: string,
    completed?: boolean,
    pagination?: { limit: number; skip?: number }
  ): Promise<ShoppingItem[] | PaginatedShoppingItems> => {
    const params: Record<string, string | number> = {};
    if (completed !== undefined) params.completed = completed.toString();
    if (pagination != null) {
      params.limit = pagination.limit;
      params.skip = pagination.skip ?? 0;
    }
    const response = await apiClient.instance.get(`/shopping/items/list/${listId}`, { params });
    return response.data;
  },

  createShoppingItem: async (data: CreateShoppingItemData): Promise<ShoppingItem> => {
    const response = await apiClient.instance.post('/shopping', data);
    invalidateCache('shopping:overview:');
    return response.data;
  },

  updateShoppingItem: async (id: string, data: UpdateShoppingItemData): Promise<ShoppingItem> => {
    const response = await apiClient.instance.patch(`/shopping/${id}`, data);
    invalidateCache('shopping:overview:');
    return response.data;
  },

  deleteShoppingItem: async (id: string): Promise<{ success: boolean }> => {
    const response = await apiClient.instance.delete(`/shopping/${id}`);
    invalidateCache('shopping:overview:');
    return response.data;
  },
};

