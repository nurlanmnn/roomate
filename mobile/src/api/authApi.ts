import { apiClient } from './apiClient';

export interface SignupData {
  name: string;
  email: string;
  password: string;
}

export interface LoginData {
  email: string;
  password: string;
}

export interface NotificationPreferences {
  enabled: boolean;
  expenses: boolean;
  calendar: boolean;
  debts: boolean;
  household: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  enabled: true,
  expenses: true,
  calendar: true,
  debts: true,
  household: true,
};

export interface User {
  _id: string;
  name: string;
  email: string;
  isEmailVerified: boolean;
  /** Login only: the email has to be confirmed before this account can be used. */
  mustVerifyEmail?: boolean;
  avatarUrl?: string;
  notificationPreferences?: NotificationPreferences;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export const authApi = {
  signup: async (data: SignupData): Promise<{ user: User }> => {
    const response = await apiClient.instance.post('/auth/signup', data);
    return response.data;
  },

  login: async (data: LoginData): Promise<AuthResponse> => {
    const response = await apiClient.instance.post('/auth/login', data);
    const authResponse: AuthResponse = response.data;
    if (!authResponse.user.mustVerifyEmail) await apiClient.setToken(authResponse.token);
    return authResponse;
  },

  getMe: async (): Promise<User> => {
    const response = await apiClient.instance.get('/auth/me');
    return response.data;
  },

  updateProfile: async (data: { name?: string; avatarUrl?: string | null }): Promise<User> => {
    const response = await apiClient.instance.patch('/auth/me', data);
    return response.data;
  },

  requestEmailChange: async (newEmail: string): Promise<{ success: boolean }> => {
    const response = await apiClient.instance.post('/auth/request-email-change', { newEmail });
    return response.data;
  },

  confirmEmailChange: async (newEmail: string, otp: string): Promise<User> => {
    const response = await apiClient.instance.post('/auth/confirm-email-change', { newEmail, otp });
    return response.data;
  },

  changePassword: async (data: { currentPassword: string; newPassword: string; signOutOthers?: boolean }): Promise<{ success: boolean; token?: string }> => {
    const response = await apiClient.instance.post('/auth/change-password', data);
    if (response.data.token) await apiClient.replaceTokenIfCurrent((response.config as any).__authToken, response.data.token);
    return response.data;
  },

  deleteAccount: async (data: { password: string }): Promise<{ success: boolean }> => {
    const response = await apiClient.instance.post('/auth/delete-account', data);
    return response.data;
  },

  verifyEmail: async (email: string, otp: string): Promise<{ success: boolean }> => {
    const response = await apiClient.instance.post('/auth/verify-email', { email, otp });
    return response.data;
  },

  resendVerification: async (email: string): Promise<{ message: string }> => {
    const response = await apiClient.instance.post('/auth/resend-verification', { email });
    return response.data;
  },

  requestPasswordReset: async (email: string): Promise<{ message: string }> => {
    const response = await apiClient.instance.post('/auth/forgot-password', { email });
    return response.data;
  },

  resetPassword: async (data: {
    email: string;
    otp: string;
    newPassword: string;
  }): Promise<{ success: boolean }> => {
    const response = await apiClient.instance.post('/auth/reset-password', data);
    return response.data;
  },

  logout: async (): Promise<void> => {
    await apiClient.clearToken();
  },

  registerPushToken: async (pushToken: string, language: string, timeZone?: string): Promise<{ success: boolean }> => {
    const response = await apiClient.instance.post('/auth/push-token', { pushToken, language, timeZone });
    return response.data;
  },

  /** This phone only; the person's other phones keep their notifications. */
  removePushToken: async (pushToken: string): Promise<{ success: boolean }> => {
    const response = await apiClient.instance.delete('/auth/push-token', { data: { pushToken } });
    return response.data;
  },

  updateNotificationPreferences: async (
    updates: Partial<NotificationPreferences>
  ): Promise<{ notificationPreferences: NotificationPreferences }> => {
    const response = await apiClient.instance.patch('/auth/me/notification-preferences', updates);
    return response.data;
  },
};

