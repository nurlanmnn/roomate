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

/** 24-hex id (Mongo ObjectId shape) for `clientId`. */
export const newSettlementId = () =>
  Math.floor(Date.now() / 1000).toString(16).padStart(8, '0') +
  Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');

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
  proofImageUrl?: string;
}

export interface NetBalanceData {
  householdId: string;
  otherUserId: string;
}

export interface NetBalanceResponse {
  settlement: Settlement;
  newNetBalance: number;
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

  netBalance: async (data: NetBalanceData): Promise<NetBalanceResponse> => {
    const response = await apiClient.instance.post('/settlements/net-balance', data);
    return response.data;
  },
};

