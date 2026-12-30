import { User } from '../models/User';
import { avatarVersion } from './mediaLinks';

const legacyAvatarFilter = {
  avatarVersion: { $exists: false },
  avatarUrl: { $type: 'string' as const, $ne: '' },
};

const fillMissingVersions = async (userId?: string): Promise<void> => {
  const cursor = User.find({ ...legacyAvatarFilter, ...(userId ? { _id: userId } : {}) })
    .select('avatarUrl').lean().cursor({ batchSize: 1 });
  // Keep only one legacy image in memory and avoid overwriting a concurrent edit.
  for await (const user of cursor) {
    if (!user.avatarUrl) continue;
    await User.updateOne(
      { _id: user._id, ...legacyAvatarFilter, avatarUrl: user.avatarUrl },
      { $set: { avatarVersion: avatarVersion(user.avatarUrl) } }
    );
  }
};

let pendingBackfill: Promise<void> | null = null;
export const backfillAvatarVersion = (userId?: string): Promise<void> => {
  // /me can join startup maintenance without reading the same legacy image twice.
  if (!pendingBackfill) {
    pendingBackfill = fillMissingVersions(userId).finally(() => { pendingBackfill = null; });
  }
  return pendingBackfill;
};
