import { useState } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  tone?: 'light' | 'dark';
  showText?: boolean;
}

export function BrandLogo({
  size = 'md',
  tone = 'light',
  showText = true,
}: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  const iconSizeClass =
    size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';

  const titleColor = tone === 'dark' ? 'text-white' : 'text-[#282828]';
  const subtitleColor = tone === 'dark' ? 'text-neutral-300' : 'text-neutral-500';

  return (
    <span className="inline-flex items-center gap-2.5 shrink-0">
      <span
        className={`${iconSizeClass} relative flex items-center justify-center rounded-lg overflow-hidden shrink-0 bg-[#F68B1E] shadow-sm`}
      >
        {!imgError ? (
          <img
            src="/images/logo.png"
            alt="Hosanna Bakery & Gifted Collections Logo"
            referrerPolicy="no-referrer"
            className="h-full w-full object-contain bg-white"
            onError={() => setImgError(true)}
          />
        ) : (
          <svg
            viewBox="0 0 48 48"
            className="h-full w-full p-1.5"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Ribboned Gift Box Base */}
            <rect x="9" y="24" width="30" height="17" rx="2.5" fill="#FFFFFF" />
            <rect x="7" y="19" width="34" height="6" rx="2" fill="#FFFFFF" />
            {/* Vertical Ribbon */}
            <rect x="21.5" y="19" width="5" height="22" fill="#F68B1E" />
            {/* Ribbon Bow Loops */}
            <path
              d="M24 19C20.5 19 16 16.5 16 13.5C16 11.4 17.8 10 19.6 10C22.2 10 24 14 24 19Z"
              fill="#FFFFFF"
            />
            <path
              d="M24 19C27.5 19 32 16.5 32 13.5C32 11.4 30.2 10 28.4 10C25.8 10 24 14 24 19Z"
              fill="#FFFFFF"
            />
            {/* Warm Bakery Croissant / Wheat Arch Crown */}
            <path
              d="M12 13C15 8.5 19.2 6.5 24 6.5C28.8 6.5 33 8.5 36 13"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="24" cy="6.5" r="2" fill="#FFFFFF" />
            <circle cx="17.5" cy="8.2" r="1.3" fill="#FFF3E0" />
            <circle cx="30.5" cy="8.2" r="1.3" fill="#FFF3E0" />
          </svg>
        )}
      </span>

      {showText && (
        <span className="flex flex-col leading-tight min-w-0">
          <span
            className={`font-display font-bold tracking-tight whitespace-nowrap ${
              size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-lg' : 'text-[15px] sm:text-base'
            } ${titleColor}`}
          >
            Hosanna Bakery
          </span>
          <span
            className={`text-[11px] font-medium whitespace-nowrap ${subtitleColor}`}
          >
            &amp; Gifted Collections
          </span>
        </span>
      )}
    </span>
  );
}
