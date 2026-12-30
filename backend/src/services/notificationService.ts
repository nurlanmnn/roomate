import { User } from '../models/User';
import { Household } from '../models/Household';
import { config } from '../config/env';
import { PushText, pushText } from '../utils/pushText';

export type NotificationType = PushText['type'];
export type NotificationCategory = 'expenses' | 'calendar' | 'debts' | 'household';

interface NotificationPayload {
  category: NotificationCategory;
  householdName: string;
  householdId?: string;
  text: PushText;
  data?: Record<string, string>;
}

interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  sound: 'default';
}

interface ExpoPushTicket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

class NotificationService {
  private readonly EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

  async sendToUser(userId: string, payload: NotificationPayload): Promise<boolean> {
    return this.sendToUsers([userId], payload);
  }

  async sendToUsers(userIds: string[], payload: NotificationPayload): Promise<boolean> {
    if (!config.notificationsEnabled || userIds.length === 0) return false;
    try {
      const [users, household] = await Promise.all([
        User.find({ _id: { $in: userIds }, 'pushDevices.0': { $exists: true } })
          .select('pushDevices notificationPreferences').lean(),
        payload.householdId
          ? Household.findById(payload.householdId).select('notificationMutedBy').lean()
          : null,
      ]);
      const muted = new Set(household?.notificationMutedBy?.map(String) ?? []);
      const messages: { userId: string; message: ExpoPushMessage }[] = [];
      for (const user of users) {
        const prefs = user.notificationPreferences;
        if (prefs?.enabled === false || prefs?.[payload.category] === false || muted.has(String(user._id))) continue;
        for (const device of user.pushDevices) {
          if (!/^(ExponentPushToken|ExpoPushToken)\[[^\]\s]+\]$/.test(device.token)) continue;
          const type = payload.text.type;
          messages.push({
            userId: String(user._id),
            message: {
              to: device.token,
              title: payload.householdName,
              body: pushText(payload.text, device.language, device.timeZone),
              data: {
                ...payload.data,
                type,
                ...(payload.householdId && type !== 'household_deleted' && type !== 'member_removed'
                  ? { householdId: payload.householdId } : {}),
              },
              sound: 'default',
            },
          });
        }
      }
      return await this.sendBatches(messages);
    } catch {
      console.error('[push] Could not prepare notifications');
      return false;
    }
  }

  async sendToHouseholdMembers(memberIds: string[], actorId: string, payload: NotificationPayload): Promise<boolean> {
    return this.sendToUsers(memberIds.map(String).filter((id) => id !== actorId), payload);
  }

  private async sendBatches(entries: { userId: string; message: ExpoPushMessage }[]): Promise<boolean> {
    let accepted = false;
    for (let i = 0; i < entries.length; i += 100) {
      const batch = entries.slice(i, i + 100);
      try {
        const response = await fetch(this.EXPO_PUSH_URL, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            ...(config.expoAccessToken ? { Authorization: `Bearer ${config.expoAccessToken}` } : {}),
          },
          body: JSON.stringify(batch.map((entry) => entry.message)),
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) {
          console.error('[push] Expo HTTP error', response.status);
          continue;
        }
        const result = await response.json() as { data?: ExpoPushTicket | ExpoPushTicket[] };
        const tickets = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
        for (let j = 0; j < batch.length; j++) {
          const ticket = tickets[j];
          if (ticket?.status === 'ok') accepted = true;
          if (ticket?.details?.error === 'DeviceNotRegistered') {
            try {
              await User.updateOne({ _id: batch[j].userId }, {
                $pull: { pushDevices: { token: batch[j].message.to } },
              });
            } catch {
              console.error('[push] Could not remove unregistered device');
            }
          }
        }
      } catch {
        console.error('[push] Expo delivery failed');
      }
    }
    return accepted;
  }

  async notifyExpenseAdded(
    memberIds: string[], actorId: string, actor: string, description: string, amount: number,
    householdId: string, householdName: string, currency: string | undefined, expenseId: string
  ): Promise<boolean> {
    return this.sendToHouseholdMembers(memberIds, actorId, {
      category: 'expenses', householdId, householdName,
      text: { type: 'expense_added', actor, description, amount, currency },
      data: { expenseId },
    });
  }

  async notifySettlementAdded(
    actorId: string, fromUserId: string, toUserId: string, amount: number,
    householdId: string, householdName: string, currency?: string
  ): Promise<boolean> {
    if (!config.notificationsEnabled) return false;
    try {
      const users = await User.find({ _id: { $in: [actorId, fromUserId, toUserId] } }).select('name').lean();
      const names = new Map(users.map((user) => [String(user._id), user.name]));
      const actor = names.get(actorId);
      if (!actor) return false;
      const results = await Promise.all([fromUserId, toUserId].filter((id) => id !== actorId).map((id) => {
        const otherUserId = id === fromUserId ? toUserId : fromUserId;
        return this.sendToUser(id, {
          category: 'debts', householdId, householdName,
          text: {
            type: 'settlement_added', actor, amount, currency, received: id === toUserId,
            counterparty: actorId === otherUserId ? undefined : names.get(otherUserId),
          },
          data: { otherUserId },
        });
      }));
      return results.some(Boolean);
    } catch {
      console.error('[push] Could not prepare settlement notification');
      return false;
    }
  }

  async notifyDebtReminder(
    userId: string, creditor: string, amount: number, otherUserId: string,
    householdId: string, householdName: string, currency?: string
  ): Promise<boolean> {
    return this.sendToUser(userId, {
      category: 'debts', householdId, householdName,
      text: { type: 'debt_reminder', creditor, amount, currency },
      data: { otherUserId },
    });
  }

  async notifyEventAdded(
    memberIds: string[], actorId: string, actor: string, title: string, date: Date,
    householdId: string, householdName: string, eventId: string
  ): Promise<boolean> {
    return this.sendToHouseholdMembers(memberIds, actorId, {
      category: 'calendar', householdId, householdName,
      text: { type: 'event_added', actor, title, date }, data: { eventId },
    });
  }

  async notifyEventUpdated(
    memberIds: string[], actorId: string, actor: string, title: string, date: Date,
    householdId: string, householdName: string, eventId: string
  ): Promise<boolean> {
    return this.sendToHouseholdMembers(memberIds, actorId, {
      category: 'calendar', householdId, householdName,
      text: { type: 'event_updated', actor, title, date }, data: { eventId },
    });
  }

  async notifyEventReminder(
    userId: string, title: string, date: Date, householdId: string, householdName: string, eventId: string
  ): Promise<boolean> {
    return this.sendToUser(userId, {
      category: 'calendar', householdId, householdName,
      text: { type: 'event_reminder', title, date }, data: { eventId },
    });
  }

  async notifyChoreTurn(userId: string, name: string, householdId: string, householdName: string, choreId: string): Promise<boolean> {
    return this.sendToUser(userId, {
      category: 'calendar', householdId, householdName,
      text: { type: 'chore_turn', name }, data: { choreId },
    });
  }

  async notifyHouseholdUpdated(memberIds: string[], actorId: string, householdName: string, householdId: string): Promise<boolean> {
    return this.sendToHouseholdMembers(memberIds, actorId, {
      category: 'household', householdId, householdName, text: { type: 'household_updated' },
    });
  }

  async notifyHouseholdDeleted(memberIds: string[], actorId: string, householdName: string): Promise<boolean> {
    return this.sendToHouseholdMembers(memberIds, actorId, {
      category: 'household', householdName, text: { type: 'household_deleted' },
    });
  }

  async notifyMemberAdded(memberIds: string[], actorId: string, name: string, householdName: string, householdId: string): Promise<boolean> {
    return this.sendToHouseholdMembers(memberIds, actorId, {
      category: 'household', householdId, householdName, text: { type: 'member_added', name },
    });
  }

  async notifyMemberLeft(memberIds: string[], actorId: string, name: string, householdName: string, householdId: string): Promise<boolean> {
    return this.sendToHouseholdMembers(memberIds, actorId, {
      category: 'household', householdId, householdName, text: { type: 'member_left', name },
    });
  }

  async notifyOwnerChanged(userId: string, actor: string, left: boolean, householdName: string, householdId: string): Promise<boolean> {
    return this.sendToUser(userId, {
      category: 'household', householdId, householdName, text: { type: 'owner_changed', actor, left },
    });
  }

  async notifyMemberRemoved(userId: string, householdName: string): Promise<boolean> {
    return this.sendToUser(userId, {
      category: 'household', householdName, text: { type: 'member_removed' },
    });
  }
}

export const notificationService = new NotificationService();
