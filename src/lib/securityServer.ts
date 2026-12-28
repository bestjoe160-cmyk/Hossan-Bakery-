import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

// Ephemeral fallback avoids hardcoding secrets while keeping single-instance dev/preview working seamlessly.
const EPHEMERAL_CHAT_SECRET = crypto.randomBytes(32).toString('hex');

function getChatSessionSecret(): string {
  const configured = (process.env['CHAT_SESSION_SECRET'] || '').trim();
  return configured || EPHEMERAL_CHAT_SECRET;
}

export function signChatSessionToken(sessionId: string): string {
  return crypto
    .createHmac('sha256', getChatSessionSecret())
    .update(`chat-session:${sessionId}`)
    .digest('hex');
}

export function verifyChatSessionToken(
  sessionId: string,
  providedToken: string | undefined | null,
): boolean {
  if (!sessionId || typeof providedToken !== 'string') return false;
  const candidate = providedToken.trim();
  if (!/^[0-9a-f]{64}$/i.test(candidate)) return false;

  const expected = signChatSessionToken(sessionId);
  const expectedBuf = Buffer.from(expected, 'hex');
  const candidateBuf = Buffer.from(candidate, 'hex');
  if (expectedBuf.length !== candidateBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, candidateBuf);
}

export function verifyPaystackWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secretKey: string,
): boolean {
  if (!secretKey || !signatureHeader || rawBody.length === 0) return false;
  const provided = signatureHeader.trim().toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(provided)) return false;

  const computed = crypto
    .createHmac('sha512', secretKey)
    .update(rawBody)
    .digest('hex');

  const computedBuf = Buffer.from(computed, 'hex');
  const providedBuf = Buffer.from(provided, 'hex');
  if (computedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(computedBuf, providedBuf);
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
  message?: string;
}

const MAX_RATE_LIMIT_BUCKETS = 10_000;

export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateLimitBucket>();

  const prune = (now: number) => {
    if (buckets.size < MAX_RATE_LIMIT_BUCKETS) return;
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) {
        buckets.delete(k);
      }
    }
    // If still full under heavy flood, drop oldest entries
    if (buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
      let dropped = 0;
      for (const k of buckets.keys()) {
        buckets.delete(k);
        dropped += 1;
        if (dropped >= 1000) break;
      }
    }
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const ip =
      (typeof req.ip === 'string' && req.ip.trim()) ||
      req.socket?.remoteAddress ||
      'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      prune(now);
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error:
          options.message ||
          'Too many requests right now. Please wait a moment and try again.',
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
