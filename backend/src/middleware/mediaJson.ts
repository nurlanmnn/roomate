import { Request, Response, NextFunction } from 'express';
import { config } from '../config/env';
import { transformMediaJson } from '../utils/mediaLinks';

/** iOS only loads https images, except from a local development server. */
export const mediaOrigin = (req: Request): string => {
  const local = /^(localhost|127\.0\.0\.1|10\.|192\.168\.)/.test(req.hostname);
  return `${local ? req.protocol : 'https'}://${req.get('host')}`;
};

export const mediaJson = (req: Request, res: Response, next: NextFunction): void => {
  const json = res.json;
  res.json = function (body: unknown) {
    const serialized = JSON.stringify(body);
    return json.call(this, serialized === undefined ? body : transformMediaJson(
      JSON.parse(serialized), mediaOrigin(req), config.jwtSecret, req.user?.userId
    ));
  };
  next();
};
