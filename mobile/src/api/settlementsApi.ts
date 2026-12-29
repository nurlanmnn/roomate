import { apiClient } from './apiClient';

export interface Settlement {
  _id: string;
  householdId: string;
  fromUserId: { _id: string; name: string; email: string; avatarUrl?: string } | string | null;
  toUserId: { _id: string; name: string; email: string; avatarUrl?: string } | string | null;
  amount: number;
  method?: string;
  note?: string;
  date: string;
  proofImageUrl?: string;
  createdAt: string;
}

export { newClientId as newSettlementId } from '../utils/clientId';

export interface CreateSettlementData {
  /** Reuse the same id when retrying, so the server records the payment only once. */
  clientId?: string;
  householdId: string;
  fromUserId: string;
  toUserId: string;
  amount: number;
  method?: string;
  note?: string;
  date: string;
  /** Writing off a debt owed to you; the server refuses more than is owed right now. */
  forgive?: boolean;
  proofImageUrl?: string;
}

export interface PaginatedSettlements {
  items: Settlement[];
  total: number;
}

export interface GetSettlementsOptions {
  limit?: number;
  skip?: number;
  fromDate?: string;
  toDate?: string;
  toUserId?: string;
  proofOnly?: boolean;
  /** Pass true when the UI needs proof thumbnails (settlement history). */
  includeProof?: boolean;
}

export const settlementsApi = {
  getSettlements: async (
    householdId: string,
    options?: GetSettlementsOptions
  ): Promise<Settlement[] | PaginatedSettlements> => {
    const response = await apiClient.instance.get(`/settlements/household/${householdId}`, {
      params: options,
    });
    return response.data;
  },

  createSettlement: async (data: CreateSettlementData): Promise<Settlement> => {
    const response = await apiClient.instance.post('/settlements', data);
    return response.data;
  },
};

