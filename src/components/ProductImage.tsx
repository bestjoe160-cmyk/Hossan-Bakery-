import { useState } from 'react';
import { Gift } from 'lucide-react';
import { sanitizeImageUrl } from '../lib/format';

interface ProductImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function ProductImage({
  src,
  alt,
  className = 'h-full w-full object-cover',
  fallbackLabel,
}: ProductImageProps) {
  const safeSrc = sanitizeImageUrl(src);
  const [failed, setFailed] = useState(false);

  if (!safeSrc || failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-orange-50 via-neutral-50 to-orange-100/70 p-4 text-center">
        <Gift className="h-8 w-8 text-[#F68B1E]/70 mb-2" strokeWidth={1.6} />
        <span className="text-xs font-medium text-neutral-600 line-clamp-2 max-w-[160px]">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
