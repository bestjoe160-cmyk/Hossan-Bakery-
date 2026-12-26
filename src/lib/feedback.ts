import type { FeedbackCategory } from './types';

export const FEEDBACK_CATEGORIES: readonly FeedbackCategory[] = [
  'Bakery & Pastries',
  'Gifted Collections',
  'Delivery & Rider',
  'Website & Ordering',
] as const;

export const FEEDBACK_MAX_COMMENT_LENGTH = 500;
export const FEEDBACK_COOLDOWN_MS = 60_000;
const FEEDBACK_COOLDOWN_KEY = 'hosanna_feedback_last_submitted_at';

export function getFeedbackCooldownRemainingSeconds(): number {
  try {
    const raw = window.localStorage.getItem(FEEDBACK_COOLDOWN_KEY);
    if (!raw) return 0;
    const lastTs = Number(raw);
    if (!Number.isFinite(lastTs) || lastTs <= 0) return 0;
    const remainingMs = FEEDBACK_COOLDOWN_MS - (Date.now() - lastTs);
    return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
  } catch {
    return 0;
  }
}

export function recordFeedbackSubmissionTimestamp(): void {
  try {
    window.localStorage.setItem(FEEDBACK_COOLDOWN_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function formatFeedbackDate(iso?: string | null): string {
  if (!iso) return 'Just now';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recent';
  return date.toLocaleDateString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
