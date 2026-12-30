import { apiClient } from './apiClient';
import type { AddressLocation } from './geoApi';

export interface HouseholdMember {
  _id: string;
  name: string;
  email: string;
  avatarUrl?: string;
}

export interface Household {
  _id: string;
  name: string;
  address?: string;
  /** Set when the address was picked from verified suggestions; cleared when the text is edited. */
  addressLocation?: AddressLocation | null;
  ownerId: string | HouseholdMember; // Can be string or populated object
  members: HouseholdMember[];
  /** User ids who have muted notifications for this household specifically. */
  notificationMutedBy?: string[];
  joinCode: string;
  /** ISO 4217 currency code (e.g. 'USD', 'EUR'). Locked once the household has
   *  any expenses or settlements; see `currencies.ts` for the supported list. */
  currency: string;
  createdAt: string;
}

// Helper to get ownerId as string
export const getOwnerIdString = (household: Household): string => {
  if (typeof household.ownerId === 'string') {
    return household.ownerId;
  }
  return household.ownerId._id;
};

export interface CreateHouseholdData {
  name: string;
  address?: string;
  addressLocation?: AddressLocation | null;
  currency?: string;
}

export interface JoinHouseholdData {
  joinCode: string;
}

export interface InvitePreview {
  name: string;
  memberCount: number;
  alreadyMember: boolean;
}

export interface UpdateHouseholdData {
  name?: string;
  address?: string;
  addressLocation?: AddressLocation | null;
  currency?: string;
}

export interface HouseholdTransactionCount {
  expenseCount: number;
  settlementCount: number;
}

export const REPORT_REASONS = ['offensive', 'harassment', 'spam', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export interface BlockedPerson {
  _id: string;
  name: string;
}

export const householdsApi = {
  getHouseholds: async (): Promise<Household[]> => {
    const response = await apiClient.instance.get('/households');
    return response.data;
  },

  createHousehold: async (data: CreateHouseholdData): Promise<Household> => {
    const response = await apiClient.instance.post('/households', data);
    return response.data;
  },

  /** Whose household a code belongs to, before joining it. */
  previewInvite: async (joinCode: string): Promise<InvitePreview> => {
    const response = await apiClient.instance.get(`/households/invite/${encodeURIComponent(joinCode)}`);
    return response.data;
  },

  joinHousehold: async (data: JoinHouseholdData): Promise<Household> => {
    const response = await apiClient.instance.post('/households/join', data);
    return response.data;
  },

  getHousehold: async (id: string): Promise<Household> => {
    const response = await apiClient.instance.get(`/households/${id}`);
    return response.data;
  },

  leaveHousehold: async (id: string): Promise<{ success: boolean; deleted?: boolean; newOwnerId?: string }> => {
    const response = await apiClient.instance.post(`/households/${id}/leave`);
    return response.data;
  },

  updateHousehold: async (id: string, data: UpdateHouseholdData): Promise<Household> => {
    const response = await apiClient.instance.put(`/households/${id}`, data);
    return response.data;
  },

  /** Owner only. A blocked person can't come back, even with a new invite code. */
  removeMember: async (householdId: string, memberId: string, block = false): Promise<Household> => {
    const response = await apiClient.instance.delete(`/households/${householdId}/members/${memberId}`, {
      params: block ? { block: true } : undefined,
    });
    return response.data;
  },

  /** Owner only: hands the household to another member. The caller stays as a member. */
  makeOwner: async (householdId: string, userId: string): Promise<Household> => {
    const response = await apiClient.instance.post(`/households/${householdId}/owner`, { userId });
    return response.data;
  },

  /** Owner only. */
  getBlocked: async (householdId: string): Promise<BlockedPerson[]> => {
    const response = await apiClient.instance.get(`/households/${householdId}/blocked`);
    return response.data;
  },

  unblock: async (householdId: string, userId: string): Promise<void> => {
    await apiClient.instance.delete(`/households/${householdId}/blocked/${userId}`);
  },

  reportMember: async (householdId: string, data: { userId: string; reason: ReportReason; note?: string }): Promise<void> => {
    await apiClient.instance.post(`/households/${householdId}/reports`, data);
  },

  deleteHousehold: async (id: string): Promise<{ success: boolean }> => {
    const response = await apiClient.instance.delete(`/households/${id}`);
    return response.data;
  },

  /** Owner only — generates a new invite code; old code stops working. */
  regenerateInviteCode: async (householdId: string): Promise<Household> => {
    const response = await apiClient.instance.post(`/households/${householdId}/regenerate-invite`);
    return response.data;
  },

  /** Member-accessible — used by settings to decide if currency is still editable. */
  getTransactionCount: async (householdId: string): Promise<HouseholdTransactionCount> => {
    const response = await apiClient.instance.get(`/households/${householdId}/transaction-count`);
    return response.data;
  },

  /**
   * Toggle whether the *current user* mutes notifications for this household.
   * Combined server-side with the global notificationPreferences.
   */
  setHouseholdNotificationMute: async (
    householdId: string,
    muted: boolean
  ): Promise<{ muted: boolean }> => {
    const response = await apiClient.instance.put(
      `/households/${householdId}/notification-mute`,
      { muted }
    );
    return response.data;
  },
};

