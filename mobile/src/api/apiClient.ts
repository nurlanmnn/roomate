import axios, { AxiosInstance, AxiosError } from 'axios';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { NativeModules } from 'react-native';
import { perfAddNetworkEntry } from '../utils/perfDebug';

const getDevServerHost = (): string | null => {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    // Older manifest format (Expo Go)
    (Constants as unknown as { manifest?: { debuggerHost?: string } }).manifest?.debuggerHost ||
    // Newer manifest format (EAS updates)
    (Constants as unknown as { manifest2?: { extra?: { expoClient?: { hostUri?: string } } } }).manifest2?.extra?.expoClient?.hostUri;

  if (!hostUri) return null;
  // hostUri looks like "192.168.0.14:8081" or "exp://192.168.0.14:8081"
  const cleaned = hostUri.replace(/^.*:\/\//, '');
  return cleaned.split(':')[0] || null;
};

const getScriptUrlHost = (): string | null => {
  const scriptURL = (NativeModules as { SourceCode?: { scriptURL?: string } }).SourceCode?.scriptURL;
  if (!scriptURL) return null;
  // scriptURL looks like "http://192.168.0.14:8081/index.bundle?..."
  try {
    return new URL(scriptURL).hostname || null;
  } catch {
    const match = scriptURL.match(/https?:\/\/([^:/]+)/);
    return match?.[1] || null;
  }
};

/**
 * Production: set via app.config.js extra.apiUrl (from EXPO_PUBLIC_API_URL at build time) or EAS env.
 * Falls back to placeholder until you configure production URL.
 */
const getApiBaseUrl = (): string => {
  if (!__DEV__) {
    const fromExtra = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;
    const fromEnv = typeof process !== 'undefined' && (process as unknown as { env?: { EXPO_PUBLIC_API_URL?: string } }).env?.EXPO_PUBLIC_API_URL;
    const prod = fromExtra || fromEnv || 'https://your-production-api.com';
    return prod.startsWith('http') ? prod : `https://${prod}`;
  }
  const host = getScriptUrlHost() || getDevServerHost() || 'localhost';
  return `http://${host}:3000`;
};

const API_BASE_URL = getApiBaseUrl();

/** Hosted HTML from the backend (`GET /legal/privacy`). Uses the same base URL as API calls. */
export type LegalPage = 'privacy' | 'terms' | 'support';

export const getLegalPageUrl = (page: LegalPage): string =>
  `${API_BASE_URL.replace(/\/$/, '')}/legal/${page}`;

/** The page an invite opens: into the app, or how to get it. */
export const getInviteUrl = (joinCode: string): string =>
  `${API_BASE_URL.replace(/\/$/, '')}/join/${joinCode}`;

class ApiClient {
  private client: AxiosInstance;
  private tokenCache: string | null = null;
  private tokenVersion = 0;
  private tokenLoaded = false;
  private storageQueue: Promise<unknown> = Promise.resolve();
  private sessionListeners = new Set<() => void>();
  private tokenLoadPromise: Promise<string | null> | null = null;

  constructor() {
    this.client = axios.create({
      baseURL: API_BASE_URL,
      timeout: 45_000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Add request interceptor to attach token
    this.client.interceptors.request.use(
      async (config) => {
        // Avoid a SecureStore read on every request (can be noticeably slow in release builds).
        const token = await this.getTokenCached();
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        (config as any).__authToken = token;
        (config as any).__perf = { startMs: Date.now() };
        return config;
      },
      (error) => {
        return Promise.reject(error);
      }
    );

    // Add response interceptor to handle errors
    this.client.interceptors.response.use(
      async (response) => {
        const sentToken = (response.config as any).__authToken;
        const renewed = response.headers['x-renewed-token'];
        if (typeof renewed === 'string' && sentToken && sentToken === this.tokenCache) {
          await this.replaceTokenIfCurrent(sentToken, renewed);
        }
        const perf = (response.config as any).__perf as { startMs?: number } | undefined;
        if (perf?.startMs) {
          perfAddNetworkEntry({
            method: (response.config.method || 'GET').toUpperCase(),
            url: String(response.config.url || ''),
            baseURL: String(response.config.baseURL || API_BASE_URL),
            status: response.status,
            durationMs: Date.now() - perf.startMs,
          });
        }
        return response;
      },
      async (error: AxiosError) => {
        const cfg = (error.config || {}) as any;
        const perf = cfg.__perf as { startMs?: number } | undefined;
        if (perf?.startMs) {
          perfAddNetworkEntry({
            method: String(cfg.method || 'GET').toUpperCase(),
            url: String(cfg.url || ''),
            baseURL: String(cfg.baseURL || API_BASE_URL),
            status: error.response?.status || 'ERR',
            durationMs: Date.now() - perf.startMs,
          });
        }
        const sentToken = cfg.__authToken;
        const data = error.response?.data as { code?: string } | undefined;
        const isMe = String(cfg.url).replace(/\?.*$/, '') === '/auth/me' && cfg.method?.toLowerCase() === 'get';
        if (error.response?.status === 401 && !String(cfg.url).includes('/auth/login') &&
            (data?.code === 'SESSION_INVALID' || isMe) && sentToken && sentToken === this.tokenCache) {
          const clearing = this.clearToken();
          this.sessionListeners.forEach((listener) => listener());
          await clearing;
        }
        return Promise.reject(error);
      }
    );
  }

  get instance(): AxiosInstance {
    return this.client;
  }

  onSessionInvalid(listener: () => void): () => void {
    this.sessionListeners.add(listener);
    return () => { this.sessionListeners.delete(listener); };
  }

  async getTokenCached(): Promise<string | null> {
    if (this.tokenLoaded) return this.tokenCache;
    if (this.tokenLoadPromise) return this.tokenLoadPromise;
    const version = this.tokenVersion;
    this.tokenLoadPromise = this.storageQueue.then(() => SecureStore.getItemAsync('auth_token', {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
    })).then((token) => {
      // A late keychain read must never undo login or logout.
      if (version === this.tokenVersion) {
        this.tokenCache = token || null;
        this.tokenLoaded = true;
      }
      return this.tokenCache;
    }).finally(() => { this.tokenLoadPromise = null; });
    return this.tokenLoadPromise;
  }

  async replaceTokenIfCurrent(sentToken: string | null | undefined, token: string): Promise<void> {
    if (sentToken && sentToken === this.tokenCache) {
      await this.setToken(token).catch(() => {});
    }
  }

  async setToken(token: string): Promise<void> {
    this.tokenVersion += 1;
    this.tokenLoaded = true;
    this.tokenCache = token;
    const write = this.storageQueue.then(() => SecureStore.setItemAsync('auth_token', token, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
    }));
    this.storageQueue = write.catch(() => {});
    await write;
  }

  async clearToken(): Promise<void> {
    this.tokenVersion += 1;
    this.tokenLoaded = true;
    this.tokenCache = null;
    const write = this.storageQueue.then(() => SecureStore.deleteItemAsync('auth_token'));
    this.storageQueue = write.catch(() => {});
    await write.catch(() => {});
  }
}

export const apiClient = new ApiClient();
