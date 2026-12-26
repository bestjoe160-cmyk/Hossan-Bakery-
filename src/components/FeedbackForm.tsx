import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, Lock, Send } from 'lucide-react';
import { StarRatingInput } from './StarRating';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MAX_COMMENT_LENGTH,
  getFeedbackCooldownRemainingSeconds,
  recordFeedbackSubmissionTimestamp,
} from '../lib/feedback';
import type { FeedbackCategory, PublicFeedbackRecord } from '../lib/types';

interface FeedbackFormProps {
  defaultName?: string;
  defaultContact?: string;
  defaultCategory?: FeedbackCategory;
  submitLabel?: string;
  compact?: boolean;
  onSubmitted?: (record: PublicFeedbackRecord | null) => void;
  onCancel?: () => void;
}

export function FeedbackForm({
  defaultName = '',
  defaultContact = '',
  defaultCategory = 'Bakery & Pastries',
  submitLabel = 'SUBMIT FEEDBACK',
  compact = false,
  onSubmitted,
  onCancel,
}: FeedbackFormProps) {
  const [customerName, setCustomerName] = useState(defaultName);
  const [contactInfo, setContactInfo] = useState(defaultContact);
  const [category, setCategory] = useState<FeedbackCategory>(defaultCategory);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  // Off-screen honeypot field to silently catch automated bots
  const [websiteUrl, setWebsiteUrl] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(() =>
    getFeedbackCooldownRemainingSeconds(),
  );

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    // Honeypot check: silently succeed without hitting the server or Supabase
    if (websiteUrl.trim().length > 0) {
      setSubmitted(true);
      onSubmitted?.(null);
      return;
    }

    const activeCooldown = getFeedbackCooldownRemainingSeconds();
    if (activeCooldown > 0) {
      setCooldownSeconds(activeCooldown);
      setError(`Please wait ${activeCooldown} seconds before submitting another review.`);
      return;
    }

    const trimmedName = customerName.trim();
    const trimmedComment = comment.trim();
    if (trimmedName.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    if (rating < 1 || rating > 5) {
      setError('Please choose a star rating from 1 to 5.');
      return;
    }
    if (trimmedComment.length < 5) {
      setError('Please write a short feedback message (at least 5 characters).');
      return;
    }
    if (trimmedComment.length > FEEDBACK_MAX_COMMENT_LENGTH) {
      setError(`Feedback message must be ${FEEDBACK_MAX_COMMENT_LENGTH} characters or fewer.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: trimmedName,
          contactInfo: contactInfo.trim(),
          category,
          rating,
          comment: trimmedComment,
          website_url: websiteUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (typeof data.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0) {
          setCooldownSeconds(Math.ceil(data.retryAfterSeconds));
        }
        setError(data.error || 'Could not submit your feedback. Please try again.');
        return;
      }

      recordFeedbackSubmissionTimestamp();
      setCooldownSeconds(60);
      setSubmitted(true);
      setComment('');
      onSubmitted?.((data.feedback as PublicFeedbackRecord | null) ?? null);
    } catch {
      setError('Network error while submitting feedback. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-center space-y-2.5">
        <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
        <h3 className="font-display text-base font-bold text-emerald-950">
          Thank you for your feedback!
        </h3>
        <p className="text-xs sm:text-sm text-emerald-800 max-w-md mx-auto">
          Your review has been published live. We truly appreciate you shopping with Hosanna Bakery &amp; Gifted Collections.
        </p>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="mt-2 inline-flex h-9 items-center justify-center rounded-md bg-[#F68B1E] px-5 text-xs font-semibold text-white hover:bg-[#E0760C] transition-colors cursor-pointer"
          >
            Done
          </button>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-3.5' : 'space-y-4'} noValidate>
      {/* Off-screen honeypot input for anti-spam */}
      <div
        className="absolute -left-[9999px] h-px w-px overflow-hidden"
        aria-hidden="true"
      >
        <label htmlFor="feedback-website-url">Website URL</label>
        <input
          id="feedback-website-url"
          name="website_url"
          type="text"
          value={websiteUrl}
          onChange={(e) => setWebsiteUrl(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="feedback-customer-name"
            className="block text-xs font-semibold text-[#282828] mb-1"
          >
            Your Name <span className="text-red-600">*</span>
          </label>
          <input
            id="feedback-customer-name"
            type="text"
            required
            maxLength={80}
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="e.g., Blessing O."
            className="h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm text-[#282828] focus:border-[#F68B1E] focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/20"
          />
        </div>

        <div>
          <label
            htmlFor="feedback-contact-info"
            className="block text-xs font-semibold text-[#282828] mb-1"
          >
            Phone or Email <span className="font-normal text-neutral-500">(Optional)</span>
          </label>
          <input
            id="feedback-contact-info"
            type="text"
            maxLength={120}
            value={contactInfo}
            onChange={(e) => setContactInfo(e.target.value)}
            placeholder="Private follow-up only"
            className="h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm text-[#282828] focus:border-[#F68B1E] focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/20"
          />
          <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-neutral-500">
            <Lock className="h-3 w-3 shrink-0" />
            <span>Never displayed publicly — only our team can see this.</span>
          </p>
        </div>
      </div>

      <div>
        <span className="block text-xs font-semibold text-[#282828] mb-1.5">
          Experience Category <span className="text-red-600">*</span>
        </span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FEEDBACK_CATEGORIES.map((item) => {
            const active = category === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                className={`rounded-md border px-2.5 py-2 text-center text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-[#F68B1E] bg-[#F68B1E] text-white shadow-sm'
                    : 'border-neutral-200 bg-[#F1F1F2] text-[#282828] hover:border-[#F68B1E]/60 hover:bg-orange-50'
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="block text-xs font-semibold text-[#282828] mb-1">
          Star Rating <span className="text-red-600">*</span>
        </span>
        <StarRatingInput value={rating} onChange={setRating} disabled={submitting} />
      </div>

      <div>
        <div className="flex items-center justify-between mb-1">
          <label
            htmlFor="feedback-comment"
            className="text-xs font-semibold text-[#282828]"
          >
            Your Feedback <span className="text-red-600">*</span>
          </label>
          <span
            className={`text-[11px] tabular-nums ${
              comment.length >= FEEDBACK_MAX_COMMENT_LENGTH
                ? 'font-semibold text-red-600'
                : 'text-neutral-500'
            }`}
          >
            {comment.length} / {FEEDBACK_MAX_COMMENT_LENGTH}
          </span>
        </div>
        <textarea
          id="feedback-comment"
          required
          rows={compact ? 3 : 4}
          maxLength={FEEDBACK_MAX_COMMENT_LENGTH}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Tell us about our bread, pastries, gift hampers, delivery rider, or website..."
          className="w-full resize-none rounded-md border border-neutral-300 bg-white px-3 py-2.5 text-sm text-[#282828] focus:border-[#F68B1E] focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/20"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
        >
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-10 items-center justify-center rounded-md border border-neutral-300 bg-white px-4 text-xs font-semibold text-[#282828] hover:bg-neutral-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting || cooldownSeconds > 0}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#F68B1E] px-5 text-xs font-semibold tracking-wide text-white shadow-sm hover:bg-[#E0760C] active:scale-[0.99] disabled:bg-neutral-300 disabled:text-neutral-600 disabled:cursor-not-allowed transition-all cursor-pointer"
        >
          {cooldownSeconds > 0 ? (
            <>
              <Clock className="h-3.5 w-3.5" />
              <span>WAIT {cooldownSeconds}S</span>
            </>
          ) : (
            <>
              <Send className="h-3.5 w-3.5" />
              <span>{submitting ? 'SUBMITTING...' : submitLabel}</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
