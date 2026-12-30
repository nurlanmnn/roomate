import mongoose, { Schema, Document } from 'mongoose';
import { avatarVersion } from '../utils/mediaLinks';
import { isPushTimeZone, PUSH_LANGUAGES, PushLanguage } from '../utils/pushText';

/**
 * Per-user push notification preferences. Mirrors the four category toggles
 * the mobile NotificationSettingsScreen exposes plus a master switch. The
 * backend filters every push via `notificationService` against these values
 * before sending — turning a category off here means the user simply doesn't
 * receive that push on any of their devices.
 *
 * Defaults to all-true so existing users (pre-feature) and new signups behave
 * exactly like before until they explicitly opt out.
 */
export interface INotificationPreferences {
  enabled: boolean;
  expenses: boolean;
  calendar: boolean;
  debts: boolean;
  household: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: INotificationPreferences = {
  enabled: true,
  expenses: true,
  calendar: true,
  debts: true,
  household: true,
};

export interface IPushDevice {
  token: string;
  language: PushLanguage;
  timeZone: string;
  updatedAt: Date;
}

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  isEmailVerified: boolean;
  avatarUrl?: string;
  avatarVersion?: string;
  sessionsValidAfter?: Date;
  endedSessions?: string[];
  pushDevices: IPushDevice[];
  notificationPreferences: INotificationPreferences;
  createdAt: Date;
}

const NotificationPreferencesSchema = new Schema<INotificationPreferences>(
  {
    enabled: { type: Boolean, default: true },
    expenses: { type: Boolean, default: true },
    calendar: { type: Boolean, default: true },
    debts: { type: Boolean, default: true },
    household: { type: Boolean, default: true },
  },
  { _id: false }
);

const PushDeviceSchema = new Schema<IPushDevice>({
  token: { type: String, required: true, trim: true },
  language: { type: String, enum: PUSH_LANGUAGES, default: 'en' },
  timeZone: { type: String, validate: isPushTimeZone, default: 'UTC' },
  updatedAt: { type: Date, default: Date.now },
}, { _id: false });

const UserSchema = new Schema<IUser>({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  passwordHash: {
    type: String,
    required: true,
  },
  isEmailVerified: {
    type: Boolean,
    default: false,
  },
  avatarUrl: {
    type: String,
    required: false,
    trim: true,
  },
  avatarVersion: { type: String },
  sessionsValidAfter: { type: Date },
  endedSessions: { type: [String], default: undefined, select: false },
  pushDevices: { type: [PushDeviceSchema], default: [], select: false },
  notificationPreferences: {
    type: NotificationPreferencesSchema,
    default: () => ({ ...DEFAULT_NOTIFICATION_PREFERENCES }),
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

UserSchema.index({ 'pushDevices.token': 1 });

UserSchema.pre('save', function () {
  if (this.isModified('avatarUrl')) {
    this.avatarVersion = this.avatarUrl ? avatarVersion(this.avatarUrl) : undefined;
  }
});

export const User = mongoose.model<IUser>('User', UserSchema);
