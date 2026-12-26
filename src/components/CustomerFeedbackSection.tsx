import { useEffect, useMemo, useState } from 'react';
import { MessageSquarePlus, Star, X } from 'lucide-react';
import { StarRatingDisplay } from './StarRating';
import { FeedbackForm } from './FeedbackForm';
import { FEEDBACK_CATEGORIES, formatFeedbackDate } from '../lib/feedback';
import type { PublicFeedbackRecord } from '../lib/types';

export function CustomerFeedbackSection() {
  const [reviews, setReviews] = useState<PublicFeedbackRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [isModalOpen, setIsModalOpen] = useState(false);

  const loadReviews = async () => {
    try {
      const res = await fetch('/api/feedback', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.feedback)) {
        setReviews(data.feedback);
      }
    } catch {
      // Quietly fail on network glitch; empty state invites new feedback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReviews();
  }, []);

  const averageRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return sum / reviews.length;
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    if (activeCategory === 'All') return reviews;
    return reviews.filter((r) => r.category === activeCategory);
  }, [reviews, activeCategory]);

  const handleNewReview = (record: PublicFeedbackRecord | null) => {
    if (record) {
      setReviews((prev) => [record, ...prev.filter((r) => r.id !== record.id)]);
      setActiveCategory('All');
    }
  };

  return (
    <section
      id="customer-reviews"
      aria-label="What Our Customers Say"
      className="overflow-hidden rounded-lg bg-white shadow-sm"
    >
      {/* Header Band */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-100 bg-white px-5 py-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#282828]">
            What Our Customers Say
          </h2>
          {reviews.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-600">
              <StarRatingDisplay rating={averageRating} size="sm" />
              <span className="font-bold text-[#282828] tabular-nums">
                {averageRating.toFixed(1)}
              </span>
              <span className="tabular-nums">
                based on {reviews.length} customer {reviews.length === 1 ? 'review' : 'reviews'}
              </span>
            </div>
          ) : (
            <p className="text-xs text-neutral-500">
              Honest feedback from shoppers across Auchi and nationwide.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#F68B1E] px-4 text-xs font-semibold tracking-wide text-white shadow-sm hover:bg-[#E0760C] active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
        >
          <MessageSquarePlus className="h-4 w-4" />
          <span>LEAVE FEEDBACK</span>
        </button>
      </div>

      {/* Category Filter Strip (only shown once reviews exist) */}
      {reviews.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto border-b border-neutral-100 bg-[#F1F1F2]/70 px-5 py-2.5 hide-scrollbar">
          {['All', ...FEEDBACK_CATEGORIES].map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#F68B1E] text-white shadow-sm'
                    : 'bg-white text-neutral-700 hover:bg-orange-50 hover:text-[#F68B1E]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      )}

      {/* Content Area */}
      <div className="bg-[#F1F1F2]/40 p-5">
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-36 animate-pulse rounded-lg bg-white" />
            ))}
          </div>
        ) : filteredReviews.length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-300 bg-white px-6 py-10 text-center space-y-2.5">
            <Star className="mx-auto h-8 w-8 text-[#F68B1E]" />
            <p className="font-display text-base font-bold text-[#282828]">
              {reviews.length === 0
                ? 'Be the first to share your experience!'
                : `No reviews in "${activeCategory}" yet`}
            </p>
            <p className="text-xs sm:text-sm text-neutral-500 max-w-md mx-auto">
              Enjoyed our fresh bread, pastries, gift hampers, or fast Auchi delivery? Let other customers know.
            </p>
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="mt-1 inline-flex h-9 items-center justify-center rounded-md bg-[#F68B1E] px-5 text-xs font-semibold text-white hover:bg-[#E0760C] transition-colors cursor-pointer"
            >
              Write a Review
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredReviews.slice(0, 9).map((review) => (
              <article
                key={review.id}
                className="flex h-full flex-col rounded-lg border border-neutral-100 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-[#282828]">
                      {review.customerName}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      {formatFeedbackDate(review.createdAt)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded bg-[#F1F1F2] px-2 py-0.5 text-[11px] font-semibold text-[#282828]">
                    {review.category}
                  </span>
                </div>

                <div className="mt-2.5">
                  <StarRatingDisplay rating={review.rating} size="sm" />
                </div>

                <p className="mt-2.5 text-sm leading-relaxed text-neutral-700 whitespace-pre-line break-words">
                  {review.comment}
                </p>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Leave Feedback Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close feedback dialog"
            onClick={() => setIsModalOpen(false)}
            className="absolute inset-0 bg-black/50 backdrop-blur-[1px] cursor-pointer"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-feedback-title"
            className="relative z-10 w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-lg bg-white p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-neutral-100 pb-3 mb-4">
              <div>
                <h3
                  id="leave-feedback-title"
                  className="font-display text-lg font-bold text-[#282828]"
                >
                  Leave Customer Feedback
                </h3>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Reviews publish instantly on our homepage. Contact info stays private.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close modal"
                className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-[#282828] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <FeedbackForm
              onSubmitted={handleNewReview}
              onCancel={() => setIsModalOpen(false)}
            />
          </div>
        </div>
      )}
    </section>
  );
}
