import type { Request, Response, NextFunction } from 'express';
import {
  getSupabaseAnonClient,
  resolveSupabaseAdminClient,
} from '../lib/supabaseServer.ts';

export interface AuthRequest extends Request {
  adminUser?: {
    id: string;
    email: string;
    role: 'admin';
  };
}

function getAllowedAdminEmails(): string[] {
  const raw = (process.env['ADMIN_EMAILS'] || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Please sign in with your admin email and password.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Missing authentication token. Please sign in again.' });
      return;
    }

    const sbAdmin = await resolveSupabaseAdminClient();
    const sbClient = sbAdmin ?? getSupabaseAnonClient();
    if (!sbClient) {
      res.status(503).json({
        error: 'Supabase authentication is not configured on the server yet.',
      });
      return;
    }

    const { data, error } = await sbClient.auth.getUser(token);
    if (error || !data?.user) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    const userEmail = (data.user.email || '').trim().toLowerCase();
    const allowlist = getAllowedAdminEmails();
    if (allowlist.length > 0 && (!userEmail || !allowlist.includes(userEmail))) {
      res.status(403).json({
        error: 'This account is not authorized to access the Admin Dashboard.',
      });
      return;
    }

    req.adminUser = {
      id: data.user.id,
      email: data.user.email || '',
      role: 'admin',
    };
    next();
  } catch (err) {
    console.error('Supabase auth verification error:', err);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
};
