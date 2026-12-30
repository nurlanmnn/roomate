import express, { Response } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { config } from '../config/env';
import { User } from '../models/User';
import { Settlement } from '../models/Settlement';
import { parseImageDataUrl, verifyMediaSignature } from '../utils/mediaLinks';

const router = express.Router();
router.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
  message: { error: 'Too many image requests, please try again later.' },
}));

const sendImage = async (res: Response, dataUrl: string | undefined, avatar: boolean) => {
  const image = dataUrl ? parseImageDataUrl(dataUrl) : null;
  if (!image) return res.sendStatus(404);
  let bytes: Buffer;
  let type = 'image/jpeg';
  try {
    // Native image processing stays out of the cold-start path.
    const { default: sharp } = await import('sharp');
    const rotated = sharp(image.bytes).rotate();
    bytes = await (avatar
      ? rotated.resize(256, 256, { fit: 'cover' })
      : rotated.resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    ).jpeg({ quality: 80 }).toBuffer();
  } catch {
    if (!['jpeg', 'jpg', 'png', 'webp', 'gif'].includes(image.format)) return res.sendStatus(404);
    bytes = image.bytes;
    type = `image/${image.format === 'jpg' ? 'jpeg' : image.format}`;
  }
  res.set('Cache-Control', avatar ? 'public, max-age=31536000, immutable' : 'private, max-age=86400');
  return res.type(type).send(bytes);
};

router.get('/avatars/:userId/:version/:sig', async (req, res) => {
  const { userId, version, sig } = req.params;
  if (!/^[a-f0-9]{24}$/i.test(userId) || !/^[a-f0-9]{16}$/.test(version) ||
      !verifyMediaSignature(config.jwtSecret, `avatar:${userId}:${version}`, sig)) {
    return res.sendStatus(404);
  }
  try {
    const user = await User.findById(userId).select('avatarUrl avatarVersion').lean();
    if (!user || user.avatarVersion !== version) return res.sendStatus(404);
    return await sendImage(res, user.avatarUrl, true);
  } catch (error) {
    console.error('Get avatar error:', error);
    return res.sendStatus(503);
  }
});

router.get('/proofs/:settlementId/:exp/:sig', async (req, res) => {
  const { settlementId, exp, sig } = req.params;
  const now = Math.floor(Date.now() / 1000);
  if (!/^[a-f0-9]{24}$/i.test(settlementId) || !/^\d{10}$/.test(exp) ||
      Number(exp) <= now || Number(exp) > now + 172800 ||
      !verifyMediaSignature(config.jwtSecret, `proof:${settlementId}:${exp}`, sig)) {
    return res.sendStatus(404);
  }
  try {
    const settlement = await Settlement.findById(settlementId).select('proofImageUrl').lean();
    return await sendImage(res, settlement?.proofImageUrl, false);
  } catch (error) {
    console.error('Get proof error:', error);
    return res.sendStatus(503);
  }
});

export default router;
