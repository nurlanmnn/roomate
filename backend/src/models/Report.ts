import mongoose, { Schema, Document } from 'mongoose';

export type ReportReason = 'offensive' | 'harassment' | 'spam' | 'other';

export interface IReport extends Document {
  householdId: mongoose.Types.ObjectId;
  reporterId: mongoose.Types.ObjectId;
  reportedUserId: mongoose.Types.ObjectId;
  reason: ReportReason;
  note?: string;
  status: 'open' | 'closed';
  createdAt: Date;
}

const ReportSchema = new Schema<IReport>({
  householdId: { type: Schema.Types.ObjectId, ref: 'Household', required: true },
  reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  reportedUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  reason: { type: String, enum: ['offensive', 'harassment', 'spam', 'other'], required: true },
  note: { type: String, trim: true, maxlength: 1000 },
  status: { type: String, enum: ['open', 'closed'], default: 'open' },
  createdAt: { type: Date, default: Date.now },
});

ReportSchema.index({ status: 1, createdAt: -1 });

export const Report = mongoose.model<IReport>('Report', ReportSchema);
