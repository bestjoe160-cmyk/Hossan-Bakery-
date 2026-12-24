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
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// In-memory signing secret fallback (never hardcoded)
const SESSION_SECRET =
  process.env['ADMIN_SESSION_SECRET']?.trim() ||
  crypto.randomBytes(32).toString('hex');

const revokedTokenIds = new Set<string>();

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

export function issueAdminToken(): { token: string; exp: number } {
  const exp = Date.now() + SESSION_TTL_MS;
  const jti = crypto.randomBytes(16).toString('hex');
  const payload = base64UrlEncode(JSON.stringify({ jti, role: 'admin', exp }));
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest(),
  );
  return { token: `${payload}.${sig}`, exp };
}

export function verifyAdminToken(
  token: string,
): { jti: string; role: 'admin'; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest(),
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

export function revokeAdminToken(token: string): void {
  const verified = verifyAdminToken(token);
  if (verified) {
    revokedTokenIds.add(verified.jti);
  }
}

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please enter the admin password to continue.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const session = verifyAdminToken(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  req.adminSession = session;
  next();
};
