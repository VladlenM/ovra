import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Asks for a user name and password (HTTP Basic) before the web UI and /api.
 * /v1 (where apps send traces and start runs) stays on API keys, and /health stays open for uptime checks.
 */
export function uiPassword(ui: { user: string; password: string }) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/v1/') || req.path === '/health') return next();
    const [scheme, encoded] = (req.headers.authorization ?? '').split(' ');
    if (scheme === 'Basic' && encoded) {
      const raw = Buffer.from(encoded, 'base64').toString();
      const at = raw.indexOf(':');
      if (at > 0 && same(raw.slice(0, at), ui.user) && same(raw.slice(at + 1), ui.password)) return next();
    }
    res.setHeader('WWW-Authenticate', 'Basic realm="Ovra", charset="UTF-8"');
    res.status(401).send('Ovra needs a password.');
  };
}
