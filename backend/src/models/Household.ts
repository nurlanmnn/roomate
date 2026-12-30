import mongoose, { Schema, Document } from 'mongoose';

/**
 * Supported ISO 4217 currency codes for a household.
 *
 * Currency is locked once the household has any expenses or settlements — so
 * keeping the list here (and in the mobile `currencies.ts` constant) in sync
 * is sufficient; we don't need per-expense currency stamps.
 */
export const SUPPORTED_CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'NZD',
  'CHF',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'CZK',
  'HUF',
  'TRY',
  'AZN',
  'RUB',
  'UAH',
  'JPY',
  'CNY',
  'KRW',
  'SGD',
  'HKD',
  'TWD',
  'INR',
  'THB',
  'IDR',
  'PHP',
  'VND',
  'AED',
  'SAR',
  'ILS',
  'EGP',
  'ZAR',
  'BRL',
  'MXN',
  'ARS',
  'CLP',
  'COP',
  'PEN',
] as const;

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export interface IHousehold extends Document {
  name: string;
  address?: string;
  addressLocation?: { lat: number; lng: number };
  ownerId: mongoose.Types.ObjectId;
  members: mongoose.Types.ObjectId[];
  blockedUserIds: mongoose.Types.ObjectId[];
  /**
   * Member user ids who have muted *this* household specifically. Combined
   * with each user's global `notificationPreferences` — a notification is
   * delivered only when the user's master + category toggles are on AND
   * their id is not in this list.
   */
  notificationMutedBy: mongoose.Types.ObjectId[];
  joinCode: string;
  currency: SupportedCurrency;
  createdAt: Date;
}

const AddressLocationSchema = new Schema({
  lat: { type: Number, required: true, min: -90, max: 90 },
  lng: { type: Number, required: true, min: -180, max: 180 },
}, { _id: false });

const HouseholdSchema = new Schema<IHousehold>({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  address: {
    type: String,
    trim: true,
  },
  addressLocation: {
    type: AddressLocationSchema,
    required: false,
  },
  ownerId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  members: [{
    type: Schema.Types.ObjectId,
    ref: 'User',
  }],
  blockedUserIds: {
    type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    default: [],
    select: false,
  },
  notificationMutedBy: {
    type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    default: [],
  },
  joinCode: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
  },
  currency: {
    type: String,
    enum: SUPPORTED_CURRENCIES,
    default: 'USD',
    required: true,
    uppercase: true,
    trim: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

HouseholdSchema.index({ members: 1 });

// select: false does not cover new documents or explicit selections.
HouseholdSchema.set('toJSON', {
  transform: (_doc, ret) => {
    const { blockedUserIds: _blockedUserIds, ...household } = ret;
    return household;
  },
});
HouseholdSchema.set('toObject', {
  transform: (_doc, ret) => {
    const { blockedUserIds: _blockedUserIds, ...household } = ret;
    return household;
  },
});

export const Household = mongoose.model<IHousehold>('Household', HouseholdSchema);

