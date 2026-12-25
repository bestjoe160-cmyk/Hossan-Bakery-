import { useEffect, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircle, Send, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { buildWhatsAppLink } from '../lib/format';
import { STORE_NAME } from '../lib/constants';

const QUICK_REPLIES = [
  'Hello! I want to order fresh bread or pastries.',
  'I would like a quote for a custom cake.',
  'Can you share delivery fees and timing?',
  'I need help tracking an existing order.',
];

export function WhatsAppWidget() {
  const { pathname } = useLocation();
  const { config } = useStore();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Keep the Staff Admin dashboard uncluttered.
  if (pathname.startsWith('/admin')) {
    return null;
  }

  const trimmed = message.trim();
  const waHref = buildWhatsAppLink(
    config.whatsappNumber,
    trimmed || `Hello ${STORE_NAME}, I would like to chat about an order.`,
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const anchor = document.createElement('a');
    anchor.href = waHref;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setMessage('');
    setOpen(false);
  };

  return (
    <div className="no-print fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="WhatsApp Live Chat"
          className="w-[calc(100vw-2.5rem)] max-w-[340px] overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl"
        >
          {/* Chat Header */}
          <div className="flex items-center justify-between gap-3 bg-[#128C7E] px-4 py-3.5 text-white">
            <div className="min-w-0">
              <p className="font-display text-sm font-bold leading-tight truncate">
                Hosanna Bakery Live Chat
              </p>
              <p className="text-[11px] text-emerald-100 truncate">
                Auchi order desk · Typically replies fast
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close WhatsApp chat"
              className="rounded-full p-1.5 text-white/90 hover:bg-white/15 transition-colors cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Chat Body */}
          <div className="bg-[#ECE5DD]/55 p-4 space-y-3 max-h-[320px] overflow-y-auto">
            <div className="rounded-xl rounded-tl-sm bg-white p-3 text-xs leading-relaxed text-[#282828] shadow-sm">
              Welcome to <strong>{STORE_NAME}</strong>. How can we help with fresh bread, pastries,
              small chops, custom cakes, or gift hampers today?
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-neutral-600">Quick messages</p>
              <div className="flex flex-col items-start gap-1.5">
                {QUICK_REPLIES.map((preset) => (
                  <a
                    key={preset}
                    href={buildWhatsAppLink(config.whatsappNumber, preset)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setOpen(false)}
                    className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-left text-xs font-medium text-emerald-900 hover:bg-emerald-50 hover:border-emerald-300 transition-colors"
                  >
                    {preset}
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Custom Message Composer */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-neutral-200 bg-white p-2.5"
          >
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your message..."
              aria-label="Write your WhatsApp message"
              className="h-9 flex-1 rounded-lg border border-neutral-300 px-3 text-xs text-[#282828] placeholder:text-neutral-400 focus:border-[#25D366] focus:outline-none focus:ring-2 focus:ring-[#25D366]/20"
            />
            <button
              type="submit"
              aria-label="Send message on WhatsApp"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#25D366] text-white hover:bg-[#1EB958] transition-colors cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Hovering WhatsApp Button */}
      <div className="group flex items-center gap-2.5">
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="hidden sm:inline-flex items-center rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#282828] shadow-md hover:border-[#25D366] hover:text-[#128C7E] transition-all duration-200 cursor-pointer whitespace-nowrap"
          >
            Chat on WhatsApp
          </button>
        )}

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label={open ? 'Close WhatsApp live chat' : 'Open WhatsApp live chat'}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg ring-4 ring-white/80 hover:bg-[#1EB958] hover:scale-105 hover:-translate-y-0.5 active:scale-95 transition-all duration-200 cursor-pointer"
        >
          {open ? (
            <X className="h-6 w-6" />
          ) : (
            <MessageCircle className="h-7 w-7" strokeWidth={2.2} />
          )}
        </button>
      </div>
    </div>
  );
}
