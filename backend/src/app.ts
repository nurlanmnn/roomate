import path from 'path';
import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config/env';
import { connectDB, ensureIndexes } from './config/db';
import authRoutes from './routes/auth';
import householdRoutes from './routes/households';
import geoRoutes from './routes/geo';
import expenseRoutes from './routes/expenses';
import expenseTemplateRoutes from './routes/expenseTemplates';
import settlementRoutes from './routes/settlements';
import shoppingRoutes from './routes/shopping';
import eventRoutes from './routes/events';
import mediaRoutes from './routes/media';
import { mediaJson } from './middleware/mediaJson';
import { safeError } from './utils/safeError';
import { runInBackground } from './utils/background';
import { backfillAvatarVersion } from './utils/avatarBackfill';
import choreRoutes from './routes/chores';
import { schedulerService } from './services/schedulerService';
import { globalApiLimiter } from './middleware/security';
import { wordFilter } from './middleware/wordFilter';
import { Household } from './models/Household';
import { User, DEFAULT_NOTIFICATION_PREFERENCES } from './models/User';
import { renderJoinPage } from './utils/joinPage';
import { renderLandingPage } from './utils/landingPage';

/**
 * Idempotent backfill — older households predate the `currency` field, so the
 * first boot after deploy stamps them with `USD` (our previous hard-coded
 * default). New documents get `USD` via the schema default, so this only ever
 * hits legacy rows once.
 */
const backfillHouseholdCurrency = async () => {
  try {
    const result = await Household.updateMany(
      { currency: { $exists: false } },
      { $set: { currency: 'USD' } }
    );
    if (result.modifiedCount > 0) {
      console.log(`Backfilled currency on ${result.modifiedCount} household(s).`);
    }
  } catch (err) {
    console.error('Household currency backfill failed:', err);
  }
};

/**
 * Stamp default notification preferences on any pre-feature user docs so the
 * mobile NotificationSettings screen never sees `undefined`. New signups
 * already get defaults via the schema.
 */
const backfillNotificationPreferences = async () => {
  try {
    const result = await User.updateMany(
      { notificationPreferences: { $exists: false } },
      { $set: { notificationPreferences: { ...DEFAULT_NOTIFICATION_PREFERENCES } } }
    );
    if (result.modifiedCount > 0) {
      console.log(
        `Backfilled notificationPreferences on ${result.modifiedCount} user(s).`
      );
    }
  } catch (err) {
    console.error('User notificationPreferences backfill failed:', err);
  }
};

/**
 * Older household docs predate the per-household mute list — make sure the
 * field exists as an empty array so reads don't return undefined.
 */
const backfillHouseholdNotificationMute = async () => {
  try {
    const result = await Household.updateMany(
      { notificationMutedBy: { $exists: false } },
      { $set: { notificationMutedBy: [] } }
    );
    if (result.modifiedCount > 0) {
      console.log(
        `Backfilled notificationMutedBy on ${result.modifiedCount} household(s).`
      );
    }
  } catch (err) {
    console.error('Household notificationMutedBy backfill failed:', err);
  }
};

let readyPromise: Promise<void> | null = null;

/** Connect only; maintenance must never delay or fail a request. */
export const ensureReady = (): Promise<void> => {
  if (!readyPromise) {
    readyPromise = connectDB().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
};

let maintenanceStarted = false;
/** Once per instance, and never from a user's request: they would wait for it. */
export const startMaintenance = (): void => {
  if (maintenanceStarted) return;
  maintenanceStarted = true;
  runInBackground(Promise.all([
    ensureIndexes(),
    backfillHouseholdCurrency(),
    backfillNotificationPreferences(),
    backfillHouseholdNotificationMute(),
    backfillAvatarVersion(),
  ]), 'Maintenance');
};

/** Constant-time check of `Authorization: Bearer <CRON_SECRET>`. */
const hasCronSecret = (header: string | undefined): boolean => {
  const secret = config.cronSecret;
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
};

const app = express();

if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
  app.set('trust proxy', 1);
}

// Middleware — React Native often sends no Origin; browsers send the web app origin
const corsOrigin = (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void
) => {
  if (process.env.NODE_ENV !== 'production') {
    callback(null, true);
    return;
  }
  if (!origin) {
    callback(null, true);
    return;
  }
  const allowed =
    origin === config.frontendUrl ||
    config.allowedOrigins.includes(origin);
  callback(null, allowed);
};

app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
    exposedHeaders: ['X-Renewed-Token'],
  })
);
app.use(
  helmet({
    crossOriginResourcePolicy: false,
  })
);
app.disable('x-powered-by');
app.use(mediaJson);

// Health check, legal pages and invite pages don't touch the database, so they sit before
// the DB gate and stay up even if Atlas is unreachable.
// Health check — includes notification flag so release QA can verify server config.
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    notificationsEnabled: config.notificationsEnabled,
  });
});

/** Landing page. Vercel serves public/ itself; the static route is for everywhere else. */
app.get('/', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  res.type('html').send(renderLandingPage(config.backendPublicUrl, config.appStoreId));
});
app.use('/site', express.static(path.join(__dirname, '..', 'public', 'site'), { maxAge: '1h', index: false }));

/** Public privacy policy (App Store Connect). */
app.get('/legal/privacy', (req, res) => {
  res.type('html');
  res.sendFile(path.join(__dirname, '..', 'public', 'legal', 'privacy.html'));
});

app.get('/legal/terms', (req, res) => {
  res.type('html');
  res.sendFile(path.join(__dirname, '..', 'public', 'legal', 'terms.html'));
});

/** Public support page (App Store Connect Support URL). */
app.get('/legal/support', (req, res) => {
  res.type('html');
  res.sendFile(path.join(__dirname, '..', 'public', 'legal', 'support.html'));
});

/** The logo in our emails. */
app.get('/email/icon.png', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'email', 'icon.png'), { maxAge: '7d' });
});

app.get('/privacy', (_req, res) => {
  res.redirect(301, '/legal/privacy');
});

app.get('/terms', (_req, res) => {
  res.redirect(301, '/legal/terms');
});

app.get('/.well-known/apple-app-site-association', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  res.status(200).json({
    applinks: {
      details: [{ appIDs: ['AS53KCG63V.com.roomate.app'], components: [{ '/': '/join/*' }] }],
    },
  });
});

/** Public invite landing page — household details require authentication. */
app.get('/join/:code', (req, res) => {
  const language = req.acceptsLanguages(['en', 'de', 'es', 'fr', 'tr']) || 'en';
  const code = /^[A-Za-z0-9]{6,12}$/.test(req.params.code)
    ? req.params.code.toUpperCase()
    : null;
  res.set('Cache-Control', 'no-store');
  res.vary('Accept-Language');
  res.set('Referrer-Policy', 'no-referrer');
  res.status(code ? 200 : 404).type('html').send(renderJoinPage(code, language, config.appStoreId));
});

app.use(async (_req, res, next) => {
  try {
    await ensureReady();
    next();
  } catch (err) {
    console.error('Database not ready:', err);
    res.status(503).json({ error: 'Service temporarily unavailable, please try again.' });
  }
});

/**
 * Runs the reminder scheduler once. On Vercel there is no long-running process
 * for `setInterval`, so a Vercel Schedule calls this every 15 minutes with
 * `Authorization: Bearer $CRON_SECRET` (see vercel.json). Registered before the
 * rate limiter so scheduled calls never count against a client's quota.
 */
app.get('/internal/run-scheduler', async (req, res) => {
  if (!hasCronSecret(req.headers.authorization)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  startMaintenance();
  if (!config.notificationsEnabled) {
    res.json({ ran: false, reason: 'notifications disabled' });
    return;
  }
  await schedulerService.runOnce();
  res.json({ ran: true });
});

app.use('/media', mediaRoutes);
app.use(globalApiLimiter);
// Body size limit for base64 image data URLs. Note: Vercel caps request bodies
// at 4.5 MB regardless of this setting.
app.use(express.json({ limit: '10mb' }));
app.use(wordFilter);

// Routes
app.use('/auth', authRoutes);
app.use('/households', householdRoutes);
app.use('/geo', geoRoutes);
app.use('/expenses', expenseRoutes);
app.use('/expense-templates', expenseTemplateRoutes);
app.use('/settlements', settlementRoutes);
app.use('/shopping', shoppingRoutes);
app.use('/events', eventRoutes);
app.use('/chores', choreRoutes);

/** Requests that never reach a route: broken JSON, too large, bad characters in the address. */
app.use((err: Error & { status?: number }, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);
  const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error('Unhandled error:', safeError(err));
  res.status(status).json({ error: status === 500 ? 'Internal server error' : 'Invalid request' });
});

export default app;
