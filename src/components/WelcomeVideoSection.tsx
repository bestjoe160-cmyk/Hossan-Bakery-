import { useState } from 'react';
import { Play, ArrowUp } from 'lucide-react';

const VIDEO_ID = 'irBVbh7VQng';
const THUMB_MAXRES = `https://i.ytimg.com/vi/${VIDEO_ID}/maxresdefault.jpg`;
const THUMB_HQ = `https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`;
const EMBED_URL = `https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&rel=0`;

interface WelcomeVideoSectionProps {
  catalogAnchorId?: string;
}

export function WelcomeVideoSection({
  catalogAnchorId = 'shop-by-category',
}: WelcomeVideoSectionProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [thumbSrc, setThumbSrc] = useState(THUMB_MAXRES);

  const handleScrollToCollections = () => {
    const target = document.getElementById(catalogAnchorId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <section
      aria-label="Welcome to Hosanna Bakery and Gifted Collections video"
      className="rounded-2xl shadow-md overflow-hidden bg-white border border-gray-100"
    >
      {/* Header strip in light gray theme */}
      <div className="border-b border-gray-100 bg-[#F1F1F2]/70 px-5 py-4 text-center">
        <p className="text-[11px] font-semibold tracking-wider text-[#F68B1E] uppercase">
          Inside Our Grand Opening
        </p>
        <h2 className="mt-1 font-display text-lg sm:text-2xl font-bold text-[#282828]">
          Welcome to Hosanna Bakery &amp; Gifted Collections
        </h2>
      </div>

      {/* Video Card + Story Caption */}
      <div className="p-4 sm:p-6 space-y-5">
        <div className="aspect-video w-full max-w-3xl mx-auto overflow-hidden rounded-2xl bg-[#282828] shadow-md relative">
          {isPlaying ? (
            <iframe
              src={EMBED_URL}
              title="Welcome to Hosanna Bakery & Gifted Collections"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="h-full w-full border-0"
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsPlaying(true)}
              aria-label="Play Welcome to Hosanna Bakery & Gifted Collections video"
              className="group relative block h-full w-full cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#F68B1E] focus:ring-offset-2"
            >
              <img
                src={thumbSrc}
                alt="Hosanna Bakery & Gifted Collections Grand Opening in Auchi, Edo State"
                loading="lazy"
                onError={() => {
                  if (thumbSrc !== THUMB_HQ) setThumbSrc(THUMB_HQ);
                }}
                onLoad={(e) => {
                  // YouTube serves a 120x90 placeholder when maxresdefault is unavailable
                  if (
                    thumbSrc === THUMB_MAXRES &&
                    e.currentTarget.naturalWidth > 0 &&
                    e.currentTarget.naturalWidth <= 120
                  ) {
                    setThumbSrc(THUMB_HQ);
                  }
                }}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/20 to-black/10 transition-opacity group-hover:from-black/45" />
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-full bg-[#F68B1E] text-white shadow-xl transition-transform duration-200 group-hover:scale-110 group-hover:bg-[#E0760C] group-active:scale-95">
                <Play className="h-7 w-7 sm:h-8 sm:w-8 fill-white ml-1" />
              </span>
              <span className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/65 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-[2px]">
                Tap to watch our story
              </span>
            </button>
          )}
        </div>

        {/* Story Caption & Smooth-Scroll CTA */}
        <div className="mx-auto max-w-2xl text-center space-y-4">
          <p className="text-sm sm:text-base leading-relaxed text-neutral-600">
            Take a look inside our Grand Opening in Auchi, Edo State—where healthy, freshly baked pastries meet thoughtfully curated gifts delivered straight to your loved ones.
          </p>

          <div>
            <button
              type="button"
              onClick={handleScrollToCollections}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#F68B1E] px-6 text-xs sm:text-sm font-semibold tracking-wide text-white shadow-sm hover:bg-[#E0760C] active:scale-[0.98] transition-all cursor-pointer"
            >
              <ArrowUp className="h-4 w-4" />
              <span>Shop Collections</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
