import mongoose from 'mongoose';
import { Expense } from '../models/Expense';
import { Settlement } from '../models/Settlement';
import { Event } from '../models/Event';
import { Household, IHousehold } from '../models/Household';
import { User, IUser } from '../models/User';
import { ChoreRotation } from '../models/ChoreRotation';
import { NotificationLog } from '../models/NotificationLog';
import { config } from '../config/env';
import { computeBalances } from '../utils/balances';
import { choreReminderPeriod, inLocalHours, latestDeviceTimeZone } from '../utils/pushSchedule';
import { notificationService, NotificationCategory } from './notificationService';

const CHECK_INTERVAL_MS = 15 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const LOG_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

type ReminderUser = Pick<IUser, 'pushDevices' | 'notificationPreferences'> & { _id: mongoose.Types.ObjectId };
type ReminderHousehold = Pick<IHousehold, 'members' | 'name' | 'currency' | 'notificationMutedBy'> & { _id: mongoose.Types.ObjectId };

const recipients = (household: ReminderHousehold, users: Map<string, ReminderUser>, category: NotificationCategory): ReminderUser[] => {
  const muted = new Set(household.notificationMutedBy?.map(String) ?? []);
  return household.members.map((id) => users.get(String(id))).filter((user): user is ReminderUser =>
    !!user && !muted.has(String(user._id)) && user.notificationPreferences?.[category] !== false);
};

const withClaim = async (key: string, now: Date, send: () => Promise<boolean>, repeatAfterMs?: number): Promise<void> => {
  try {
    // A fresh existing key does not match; the unique index makes competing upserts lose.
    await NotificationLog.findOneAndUpdate(
      { key, ...(repeatAfterMs ? { lastSentAt: { $lte: new Date(now.getTime() - repeatAfterMs) } } : { lastSentAt: { $exists: false } }) },
      { $set: { lastSentAt: now, expiresAt: new Date(now.getTime() + LOG_RETENTION_MS) } },
      { upsert: true }
    );
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return;
    throw error;
  }

  let delivered = false;
  try {
    delivered = await send();
  } finally {
    if (!delivered) await NotificationLog.deleteOne({ key, lastSentAt: now });
  }
};

class SchedulerService {
  private intervalId: NodeJS.Timeout | null = null;

  start(): void {
    this.runOnce();
    this.intervalId = setInterval(() => { this.runOnce(); }, CHECK_INTERVAL_MS);
  }

  stop(): void {
    if (this.intervalId) clearInterval(this.intervalId);
    this.intervalId = null;
  }

  async runOnce(): Promise<void> {
    if (!config.notificationsEnabled) return;
    try {
      const eligibleUsers = await User.find({
        'pushDevices.0': { $exists: true },
        'notificationPreferences.enabled': { $ne: false },
      }).select('pushDevices notificationPreferences').lean();
      if (eligibleUsers.length === 0) return;
      const users = new Map(eligibleUsers.map((user) => [String(user._id), user]));
      const households = await Household.find({ members: { $in: eligibleUsers.map((user) => user._id) } })
        .select('members name currency notificationMutedBy').lean();
      if (households.length === 0) return;
      const now = new Date();
      await Promise.all([
        this.sendEventReminders(now, households, users),
        this.sendDebtReminders(now, households, users),
        this.sendChoreReminders(now, households, users),
      ].map((task) => task.catch(() => { console.error('[scheduler] Reminder task failed'); })));
    } catch {
      console.error('[scheduler] Could not load reminder recipients');
    }
  }

  private async sendEventReminders(now: Date, households: ReminderHousehold[], users: Map<string, ReminderUser>): Promise<void> {
    const events = await Event.find({
      householdId: { $in: households.map((h) => h._id) },
      date: { $gt: now, $lte: new Date(now.getTime() + 60 * 60 * 1000) },
    }).select('title date householdId').lean();
    const householdById = new Map(households.map((h) => [String(h._id), h]));
    for (const event of events) {
      const household = householdById.get(String(event.householdId));
      if (!household) continue;
      for (const user of recipients(household, users, 'calendar')) {
        const key = `event:${event._id}:${new Date(event.date).toISOString()}:${user._id}`;
        await withClaim(key, now, () => notificationService.notifyEventReminder(
          String(user._id), event.title, event.date, String(household._id), household.name, String(event._id)
        ));
      }
    }
  }

  private async sendDebtReminders(now: Date, households: ReminderHousehold[], users: Map<string, ReminderUser>): Promise<void> {
    const householdIds = households.map((h) => h._id);
    const [expenses, settlements] = await Promise.all([
      Expense.find({ householdId: { $in: householdIds } }).select('householdId paidBy participants shares').lean(),
      Settlement.find({ householdId: { $in: householdIds } }).select('householdId fromUserId toUserId amount').lean(),
    ]);
    const candidates: { fromUserId: string; toUserId: string; amount: number; household: ReminderHousehold }[] = [];
    for (const household of households) {
      const debtors = new Set(recipients(household, users, 'debts')
        .filter((user) => inLocalHours(now, latestDeviceTimeZone(user.pushDevices), 10)).map((user) => String(user._id)));
      if (debtors.size === 0) continue;
      const id = String(household._id);
      const balances = computeBalances(
        expenses.filter((e) => String(e.householdId) === id) as never,
        settlements.filter((s) => String(s.householdId) === id) as never
      );
      for (const balance of balances) {
        if (balance.amount >= 1 && debtors.has(balance.fromUserId)) candidates.push({ ...balance, household });
      }
    }
    if (candidates.length === 0) return;
    const creditors = await User.find({ _id: { $in: [...new Set(candidates.map((c) => c.toUserId))] } }).select('name').lean();
    const names = new Map(creditors.map((user) => [String(user._id), user.name]));
    for (const { fromUserId, toUserId, amount, household } of candidates) {
      const creditor = names.get(toUserId);
      if (!creditor) continue;
      await withClaim(`debt:${fromUserId}:${toUserId}:${household._id}`, now, () => notificationService.notifyDebtReminder(
        fromUserId, creditor, amount, toUserId, String(household._id), household.name, household.currency
      ), WEEK_MS);
    }
  }

  private async sendChoreReminders(now: Date, households: ReminderHousehold[], users: Map<string, ReminderUser>): Promise<void> {
    const chores = await ChoreRotation.find({ householdId: { $in: households.map((h) => h._id) } })
      .select('householdId name startDate frequency rotationOrder periodOverrides completions').lean();
    const householdById = new Map(households.map((h) => [String(h._id), h]));
    for (const chore of chores) {
      const household = householdById.get(String(chore.householdId));
      if (!household) continue;
      for (const user of recipients(household, users, 'calendar')) {
        const period = choreReminderPeriod(chore, household.members.map(String), String(user._id), now, latestDeviceTimeZone(user.pushDevices));
        if (!period) continue;
        const key = `chore:${chore._id}:${period.toISOString()}:${user._id}`;
        await withClaim(key, now, () => notificationService.notifyChoreTurn(
          String(user._id), chore.name, String(household._id), household.name, String(chore._id)
        ));
      }
    }
  }
}

export const schedulerService = new SchedulerService();
