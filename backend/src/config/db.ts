import mongoose from 'mongoose';
import { config } from './env';

/**
 * Connects once and reuses the connection. Throws on failure (the caller
 * decides whether to exit or retry) — on Vercel, exiting the process would
 * just kill the function instance.
 */
export const connectDB = async (): Promise<void> => {
  if (mongoose.connection.readyState === 1) return;
  try {
    await mongoose.connect(config.mongodbUri, {
      // Serverless instances come and go; keep each one's pool small so Atlas
      // M0's connection limit is never close.
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 10000,
      // Opening the app wakes several instances at once. If each one checked every collection and
      // index, requests would queue behind that work; `ensureIndexes` runs on the schedule instead.
      autoIndex: !process.env.VERCEL,
      autoCreate: !process.env.VERCEL,
    });
    const { host, name } = mongoose.connection;
    console.log(`MongoDB connected successfully (host=${host}, db=${name})`);
  } catch (error) {
    console.error('MongoDB connection error:', error);
    throw error;
  }
};

/** Builds indexes added since the last deploy. Does nothing for the ones that already exist. */
export const ensureIndexes = async (): Promise<void> => {
  for (const model of Object.values(mongoose.models)) await model.createIndexes();
};
