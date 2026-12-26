import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallPrompt() {
  const { isInstallable, isInstalled, isIOSSafari, isDismissed, install, dismiss } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Never show when already installed, dismissed, or when browser doesn't support install.
  if (isInstalled || isDismissed || (!isInstallable && !isIOSSafari)) {
    return null;
  }

  return (
    <>
      <div className="no-print fixed bottom-22 left-3 right-3 sm:left-4 sm:right-auto sm:max-w-sm lg:bottom-5 lg:left-5 z-40 rounded-xl border border-neutral-200 bg-white/95 p-3 shadow-lg backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <img
            src="/pwa-192x192.png"
            alt="Hosanna Bakery"
            className="h-10 w-10 shrink-0 rounded-lg"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-[#282828]">
              Install Hosanna Bakery
            </p>
            <p className="truncate text-xs text-neutral-500">
              {isIOSSafari
                ? 'Add to Home Screen for faster ordering'
                : 'Quick access from your home screen'}
            </p>
          </div>

          {isInstallable ? (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#F68B1E] px-3 text-xs font-semibold text-white hover:bg-[#E0760C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install App</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#F68B1E] px-3 text-xs font-semibold text-white hover:bg-[#E0760C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Share className="h-3.5 w-3.5" />
              <span>Install App</span>
            </button>
          )}

          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss install prompt"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-[#282828] transition-colors shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {showIOSGuide && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl space-y-3">
            <div className="flex items-start justify-between gap-3">
              <h2
                id="ios-install-title"
                className="font-display text-base font-bold text-[#282828]"
              >
                Add to iPhone / iPad Home Screen
              </h2>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close instructions"
                className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-[#282828] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="space-y-2 text-sm text-neutral-600 list-decimal list-inside">
              <li>
                Tap the <strong>Share</strong> icon in your Safari toolbar.
              </li>
              <li>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong>Add</strong> in the top-right corner.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-2 h-10 w-full rounded-md bg-[#282828] text-xs font-semibold text-white hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
