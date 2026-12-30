import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: process.env.PORT || 3000,
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/roommate-app',
  jwtSecret: process.env.JWT_SECRET || 'change-this-secret',
  // Email (Brevo SMTP)
  brevoSmtpHost: process.env.BREVO_SMTP_HOST || 'smtp-relay.brevo.com',
  brevoSmtpPort: process.env.BREVO_SMTP_PORT || '587',
  brevoSmtpUser: process.env.BREVO_SMTP_USER || '', // typically your Brevo login email
  brevoSmtpPass: process.env.BREVO_SMTP_PASS || '', // SMTP key generated in Brevo
  emailFrom: process.env.EMAIL_FROM || 'noreply@roommate-app.com',
  supportEmail: process.env.SUPPORT_EMAIL || 'support.roomateapp@gmail.com',
  /** Optional absolute URL (https) to a logo image for HTML emails. If unset, a text wordmark is used. */
  emailLogoUrl: (process.env.EMAIL_LOGO_URL || '').trim(),
  backendPublicUrl: process.env.BACKEND_PUBLIC_URL || 'http://localhost:3000',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:19006',
  appStoreId: /^\d+$/.test((process.env.APP_STORE_ID || '').trim()) ? process.env.APP_STORE_ID!.trim() : undefined,
  /** Comma-separated extra CORS origins for production (e.g. marketing site). Native apps often send no Origin. */
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  /**
   * Feature flag — push notifications are disabled by default while the feature
   * is still being polished. Set NOTIFICATIONS_ENABLED=true on the server to
   * re-enable push sending and the background scheduler.
   */
  notificationsEnabled: (process.env.NOTIFICATIONS_ENABLED || '').toLowerCase() === 'true',
  /**
   * If you enable “Enhanced security for push notifications” on expo.dev (account
   * → access tokens), Expo’s push API returns UNAUTHORIZED without this header.
   * Create a token with push permissions and set: EXPO_ACCESS_TOKEN=...
   */
  expoAccessToken: (process.env.EXPO_ACCESS_TOKEN || '').trim(),
  /**
   * Shared secret for GET /internal/run-scheduler. Vercel Schedules send it as
   * `Authorization: Bearer <CRON_SECRET>` automatically when the env var is set.
   * If unset, the endpoint rejects every call.
   */
  cronSecret: (process.env.CRON_SECRET || '').trim(),
};

export const getEnv = () => config;

