import mongoose, { Schema, Document } from 'mongoose';

export interface INotificationLog extends Document {
  key: string;
  lastSentAt: Date;
  expiresAt: Date;
}

const NotificationLogSchema = new Schema<INotificationLog>({
  key: { type: String, required: true, unique: true },
  // Also serves as the claim timestamp while delivery is in progress.
  lastSentAt: { type: Date, required: true, default: Date.now },
  expiresAt: { type: Date, required: true },
});

NotificationLogSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const NotificationLog = mongoose.model<INotificationLog>('NotificationLog', NotificationLogSchema);
