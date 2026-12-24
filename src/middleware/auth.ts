import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { adminCredentials } from '../db/schema.ts';
import { resolveSupabaseAdminClient } from '../lib/supabaseServer.ts';

export interface AuthRequest extends Request {
  adminSession?: {
    jti: string;
    role: 'admin';
    exp: number;
  };
}

const ADMIN_CREDENTIAL_KEY = 'primary_admin';
const SESSION_SECRET_KEY = 'session_secret';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Process-level cache for the active signing secret (never hardcoded)
let cachedSessionSecret: string | null = null;
let sessionSecretPromise: Promise<string> | null = null;
let ephemeralFallbackSecret: string | null = null;

const revokedTokenIds = new Set<string>();

function deriveSharedEnvFallback(): string | null {
  const sharedMaterial = [
    process.env['ADMIN_PASSWORD']?.trim() || '',
    process.env['SUPABASE_SERVICE_ROLE_KEY']?.trim() || '',
    process.env['SQL_PASSWORD']?.trim() || '',
  ]
    .filter(Boolean)
    .join('|');
  if (!sharedMaterial) return null;
  return crypto
    .createHmac('sha256', sharedMaterial)
    .update('hosanna-admin-session-v1')
    .digest('hex');
}

async function loadOrCreatePersistedSessionSecret(): Promise<string> {
  const sbAdmin = await resolveSupabaseAdminClient();
  if (sbAdmin) {
    const { data: existing, error: readErr } = await sbAdmin
      .from('admin_credentials')
      .select('password_hash')
      .eq('key_name', SESSION_SECRET_KEY)
      .maybeSingle();
    if (readErr) {
      throw readErr;
    }
    if (existing?.password_hash) {
      return existing.password_hash;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    const { error: insertErr } = await sbAdmin
      .from('admin_credentials')
      .insert({ key_name: SESSION_SECRET_KEY, password_hash: generated });
    if (!insertErr) {
      return generated;
    }
    // Concurrent cold start won the insert — re-read the winning row
    const { data: retry, error: retryErr } = await sbAdmin
      .from('admin_credentials')
      .select('password_hash')
      .eq('key_name', SESSION_SECRET_KEY)
      .maybeSingle();
    if (retryErr || !retry?.password_hash) {
      throw retryErr || insertErr;
    }
    return retry.password_hash;
  }

  const rows = await db
    .select({ passwordHash: adminCredentials.passwordHash })
    .from(adminCredentials)
    .where(eq(adminCredentials.keyName, SESSION_SECRET_KEY))
    .limit(1);
  if (rows[0]?.passwordHash) {
    return rows[0].passwordHash;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  await db
    .insert(adminCredentials)
    .values({
      keyName: SESSION_SECRET_KEY,
      passwordHash: generated,
    })
    .onConflictDoNothing({ target: adminCredentials.keyName });

  const finalRows = await db
    .select({ passwordHash: adminCredentials.passwordHash })
    .from(adminCredentials)
    .where(eq(adminCredentials.keyName, SESSION_SECRET_KEY))
    .limit(1);
  return finalRows[0]?.passwordHash ?? generated;
}

export async function resolveSessionSecret(): Promise<string> {
  const envSecret = process.env['ADMIN_SESSION_SECRET']?.trim();
  if (envSecret) {
    return envSecret;
  }
  if (cachedSessionSecret) {
    return cachedSessionSecret;
  }
  if (!sessionSecretPromise) {
    sessionSecretPromise = (async () => {
      try {
        const persisted = await loadOrCreatePersistedSessionSecret();
        cachedSessionSecret = persisted;
        return persisted;
      } catch (err) {
        console.warn(
          'Could not load persisted session secret, using derived fallback:',
          err instanceof Error ? err.message : 'unknown error',
        );
        const derived = deriveSharedEnvFallback();
        if (derived) {
          return derived;
        }
        if (!ephemeralFallbackSecret) {
          ephemeralFallbackSecret = crypto.randomBytes(32).toString('hex');
        }
        return ephemeralFallbackSecret;
      } finally {
        sessionSecretPromise = null;
      }
    })();
  }
  return sessionSecretPromise;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, keyBuf.length);
    return keyBuf.length === derived.length && crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

export function verifyEnvPassword(password: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

export function getEnvAdminPassword(): string {
  return (process.env['ADMIN_PASSWORD'] || '').trim();
}

export async function getStoredAdminHash(): Promise<string | null> {
  const sbAdmin = await resolveSupabaseAdminClient();
  if (sbAdmin) {
    const { data, error } = await sbAdmin
      .from('admin_credentials')
      .select('password_hash')
      .eq('key_name', ADMIN_CREDENTIAL_KEY)
      .maybeSingle();
    if (error) {
      throw new Error('Failed to load admin credentials from Supabase.', { cause: error });
    }
    return data?.password_hash ?? null;
  }
  const rows = await db
    .select({ passwordHash: adminCredentials.passwordHash })
    .from(adminCredentials)
    .where(eq(adminCredentials.keyName, ADMIN_CREDENTIAL_KEY))
    .limit(1);
  return rows[0]?.passwordHash ?? null;
}

export async function saveInitialAdminPassword(password: string): Promise<boolean> {
  const passwordHash = hashPassword(password);
  const sbAdmin = await resolveSupabaseAdminClient();
  if (sbAdmin) {
    const { data: existing, error: readErr } = await sbAdmin
      .from('admin_credentials')
      .select('id')
      .eq('key_name', ADMIN_CREDENTIAL_KEY)
      .maybeSingle();
    if (readErr) {
      throw new Error('Failed to check admin credentials in Supabase.', { cause: readErr });
    }
    if (existing) return false;
    const { error: insertErr } = await sbAdmin
      .from('admin_credentials')
      .insert({ key_name: ADMIN_CREDENTIAL_KEY, password_hash: passwordHash });
    if (insertErr) {
      if (insertErr.code === '23505') return false;
      throw new Error('Failed to save admin credentials in Supabase.', { cause: insertErr });
    }
    return true;
  }
  const inserted = await db
    .insert(adminCredentials)
    .values({
      keyName: ADMIN_CREDENTIAL_KEY,
      passwordHash,
    })
    .onConflictDoNothing({ target: adminCredentials.keyName })
    .returning({ id: adminCredentials.id });
  return inserted.length > 0;
}

export async function issueAdminToken(): Promise<{ token: string; exp: number }> {
  const secret = await resolveSessionSecret();
  const exp = Date.now() + SESSION_TTL_MS;
  const jti = crypto.randomBytes(16).toString('hex');
  const payload = base64UrlEncode(JSON.stringify({ jti, role: 'admin', exp }));
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(payload).digest(),
  );
  return { token: `${payload}.${sig}`, exp };
}

export async function verifyAdminToken(
  token: string,
): Promise<{ jti: string; role: 'admin'; exp: number } | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const secret = await resolveSessionSecret();
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(payloadB64).digest(),
  );
  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
      jti?: string;
      role?: string;
      exp?: number;
    };
    if (
      !parsed.jti ||
      parsed.role !== 'admin' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now() ||
      revokedTokenIds.has(parsed.jti)
    ) {
      return null;
    }
    return { jti: parsed.jti, role: 'admin', exp: parsed.exp };
  } catch {
    return null;
  }
}

export async function revokeAdminToken(token: string): Promise<void> {
  const verified = await verifyAdminToken(token);
  if (verified) {
    revokedTokenIds.add(verified.jti);
  }
}

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Please enter the admin password to continue.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const session = await verifyAdminToken(token);
    if (!session) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    req.adminSession = session;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
};
