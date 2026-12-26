import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, RefreshCw, Search, Star, Trash2, X } from 'lucide-react';
import { StarRatingDisplay } from './StarRating';
import { FEEDBACK_CATEGORIES, formatFeedbackDate } from '../lib/feedback';
import type { AdminFeedbackRecord } from '../lib/types';

interface AdminFeedbackTabProps {
  adminFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onUnauthorized: () => void;
  showToast: (text: string, tone?: 'success' | 'info' | 'error') => void;
}

export function AdminFeedbackTab({
  adminFetch,
  onUnauthorized,
  showToast,
}: AdminFeedbackTabProps) {
  const [items, setItems] = useState<AdminFeedbackRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminFeedbackRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadFeedback = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminFetch('/api/admin/feedback', { cache: 'no-store' });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Unable to load customer feedback.');
        return;
      }
      setItems(Array.isArray(data.feedback) ? data.feedback : []);
    } catch {
      setError('Network error while loading customer feedback.');
    } finally {
      setLoading(false);
    }
  }, [adminFetch, onUnauthorized]);

  useEffect(() => {
    void loadFeedback();
  }, [loadFeedback]);

  const averageRating = useMemo(() => {
    if (items.length === 0) return 0;
    return items.reduce((sum, item) => sum + item.rating, 0) / items.length;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.customerName.toLowerCase().includes(q) ||
        item.comment.toLowerCase().includes(q) ||
        item.contactInfo.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [items, categoryFilter, searchQuery]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await adminFetch(`/api/admin/feedback/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        cache: 'no-store',
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Could not delete feedback entry.', 'error');
        return;
      }
      setItems((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      showToast(`Deleted review from ${deleteTarget.customerName}.`);
      setDeleteTarget(null);
    } catch {
      showToast('Network error while deleting feedback.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="rounded-lg bg-white shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-5 py-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#282828]">
            Customer Feedback &amp; Reviews ({items.length})
          </h2>
          <p className="mt-0.5 text-xs text-neutral-500">
            Review ratings, view private customer contact details, and remove spam entries.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadFeedback()}
          disabled={loading}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 text-xs font-semibold text-[#282828] hover:bg-neutral-100 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Summary & Filters */}
      <div className="grid grid-cols-1 gap-3 border-b border-neutral-100 bg-[#F1F1F2]/60 px-5 py-3.5 sm:grid-cols-12 sm:items-center">
        <div className="sm:col-span-4 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#F68B1E]">
            <Star className="h-5 w-5 fill-[#F68B1E]" />
          </div>
          <div>
            <p className="text-lg font-bold leading-tight text-[#282828] tabular-nums">
              {items.length > 0 ? averageRating.toFixed(1) : '—'}
              <span className="ml-1 text-xs font-normal text-neutral-500">/ 5.0</span>
            </p>
            <p className="text-[11px] text-neutral-600 tabular-nums">
              Average across {items.length} review{items.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="sm:col-span-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, comment, or contact..."
              className="h-9 w-full rounded-md border border-neutral-300 bg-white pl-8 pr-3 text-sm sm:text-xs text-[#282828] focus:border-[#F68B1E] focus:outline-none"
            />
          </div>
        </div>

        <div className="sm:col-span-4">
          <select
            aria-label="Filter feedback by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm sm:text-xs font-medium text-[#282828] focus:border-[#F68B1E] focus:outline-none"
          >
            <option value="All">All Categories</option>
            {FEEDBACK_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Body */}
      <div className="p-5">
        {error && (
          <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
            {error}
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="py-12 text-center text-sm text-neutral-500">
            Loading customer feedback...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-6 py-12 text-center">
            <p className="font-display text-sm font-bold text-[#282828]">
              {items.length === 0
                ? 'No customer feedback submitted yet'
                : 'No reviews match your current search or filter'}
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Reviews submitted from the homepage or after checkout will appear here immediately.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {filteredItems.map((entry) => (
              <article
                key={entry.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-neutral-200 bg-white p-4 shadow-sm"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-[#282828]">
                        {entry.customerName}
                      </h3>
                      <p className="text-[11px] text-neutral-500">
                        {formatFeedbackDate(entry.createdAt)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded bg-[#F1F1F2] px-2 py-0.5 text-[11px] font-semibold text-[#282828]">
                      {entry.category}
                    </span>
                  </div>

                  <StarRatingDisplay rating={entry.rating} size="sm" />

                  <p className="text-sm leading-relaxed text-neutral-700 whitespace-pre-line break-words">
                    {entry.comment}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-3">
                  {entry.contactInfo ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5 rounded bg-orange-50 px-2.5 py-1 text-[11px] font-medium text-[#282828]">
                      <Lock className="h-3 w-3 shrink-0 text-[#F68B1E]" />
                      <span className="truncate">{entry.contactInfo}</span>
                    </span>
                  ) : (
                    <span className="text-[11px] text-neutral-400">No private contact left</span>
                  )}

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(entry)}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Cancel delete"
            onClick={() => !deleting && setDeleteTarget(null)}
            className="absolute inset-0 bg-black/50 backdrop-blur-[1px] cursor-pointer"
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded-lg bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#282828]">
                  Delete this review?
                </h3>
                <p className="mt-1 text-xs text-neutral-600">
                  This permanently removes <strong>{deleteTarget.customerName}</strong>&apos;s feedback from the storefront and database.
                </p>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                aria-label="Close modal"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-md bg-[#F1F1F2] p-3 text-xs text-neutral-700 line-clamp-3">
              {deleteTarget.comment}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="inline-flex h-9 items-center justify-center rounded-md border border-neutral-300 bg-white px-4 text-xs font-semibold text-[#282828] hover:bg-neutral-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="inline-flex h-9 items-center justify-center rounded-md bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete Review'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
