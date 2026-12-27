import { useEffect, useState } from 'react';
import { Gift } from 'lucide-react';
import { sanitizeImageUrl } from '../lib/format';

interface ProductImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  eager?: boolean;
  sizes?: string;
}

export function ProductImage({
  src,
  alt,
  className = 'h-full w-full object-cover',
  fallbackLabel,
  eager = false,
  sizes = '(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw',
}: ProductImageProps) {
  const safeSrc = sanitizeImageUrl(src);
  const [failed, setFailed] = useState(false);

  // Reset error state whenever the image URL changes (e.g., after uploading a new photo)
  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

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
      key={safeSrc}
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      sizes={sizes}
      onError={() => setFailed(true)}
    />
  );
}
