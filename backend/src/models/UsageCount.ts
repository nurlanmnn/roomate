import mongoose, { Schema } from 'mongoose';

/** Counters shared by every server instance; in-memory limits reset whenever one restarts. */
interface IUsageCount {
  _id: string;
  count: number;
  /** Missing on counters that never reset. */
  expiresAt?: Date;
}

const usageCountSchema = new Schema<IUsageCount>({
  _id: { type: String, required: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, index: { expireAfterSeconds: 0 } },
}, { versionKey: false });

export const UsageCount = mongoose.model<IUsageCount>('UsageCount', usageCountSchema);
