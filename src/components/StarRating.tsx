import { Star } from 'lucide-react';

interface StarRatingDisplayProps {
  rating: number;
  size?: 'sm' | 'md' | 'lg';
}

export function StarRatingDisplay({ rating, size = 'sm' }: StarRatingDisplayProps) {
  const safeRating = Math.max(0, Math.min(5, Math.round(rating)));
  const iconClass =
    size === 'lg' ? 'h-5 w-5' : size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  return (
    <div
      className="inline-flex items-center gap-0.5"
      aria-label={`${safeRating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= safeRating;
        return (
          <Star
            key={star}
            className={`${iconClass} ${
              filled
                ? 'fill-[#F68B1E] text-[#F68B1E]'
                : 'fill-neutral-200 text-neutral-300'
            }`}
          />
        );
      })}
    </div>
  );
}

interface StarRatingInputProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Needs improvement',
  2: 'Fair',
  3: 'Good',
  4: 'Very good',
  5: 'Excellent',
};

export function StarRatingInput({
  value,
  onChange,
  disabled = false,
}: StarRatingInputProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-1" role="radiogroup" aria-label="Star rating">
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= value;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${star} star${star === 1 ? '' : 's'} — ${RATING_LABELS[star]}`}
              disabled={disabled}
              onClick={() => onChange(star)}
              className="rounded-md p-1 transition-transform hover:scale-110 active:scale-95 focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Star
                className={`h-7 w-7 transition-colors ${
                  filled
                    ? 'fill-[#F68B1E] text-[#F68B1E]'
                    : 'fill-neutral-100 text-neutral-300 hover:text-[#F68B1E]/70'
                }`}
              />
            </button>
          );
        })}
      </div>
      <span className="text-xs font-semibold text-neutral-600">
        {value > 0 ? RATING_LABELS[value] : 'Select a rating'}
      </span>
    </div>
  );
}
