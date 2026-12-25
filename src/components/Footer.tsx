import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Clock, Phone, MessageCircle } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useStore } from '../context/StoreContext';
import { STORE_ADDRESS, STORE_HOURS } from '../lib/constants';
import { buildWhatsAppLink } from '../lib/format';

export function Footer() {
  const { config, showToast } = useStore();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubscribe = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (res.ok) {
        setEmail('');
        showToast('Subscribed! Watch your inbox for fresh bake drops & gift deals.');
      } else {
        const data = await res.json().catch(() => null);
        showToast(data?.error || 'Please enter a valid email address.', 'error');
      }
    } catch {
      showToast('Could not subscribe right now.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer className="bg-[#282828] text-neutral-300 mt-12">
      {/* Newsletter Band */}
      <div className="bg-[#1F1F1F] border-b border-white/10">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-5 px-4 py-8 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-white">
              Fresh Bakes &amp; Gift Offers in Your Inbox
            </h2>
            <p className="text-sm text-neutral-400">
              Subscribe for daily Auchi bake specials, seasonal hamper launches, and cake discounts.
            </p>
          </div>
          <form
            onSubmit={handleSubscribe}
            className="flex w-full max-w-md items-stretch gap-2"
          >
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email address"
              aria-label="Email address for newsletter"
              className="h-11 flex-1 rounded-md bg-white px-4 text-sm text-[#282828] placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#F68B1E]"
            />
            <button
              type="submit"
              disabled={submitting}
              className="h-11 rounded-md bg-[#F68B1E] px-5 text-xs font-semibold tracking-wide text-white hover:bg-[#E0760C] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {submitting ? 'SAVING...' : 'SUBSCRIBE'}
            </button>
          </form>
        </div>
      </div>

      {/* Main Footer Grid */}
      <div className="mx-auto max-w-[1280px] px-4 py-10">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <BrandLogo size="md" tone="dark" />
            <p className="text-sm leading-relaxed text-neutral-400">
              Launched July 2026 in Auchi, Edo State — bringing together warm, daily-baked
              bread and pastries with thoughtfully curated gifts from talented local artisans.
            </p>
            <a
              href={buildWhatsAppLink(
                config.whatsappNumber,
                'Hello Hosanna Bakery & Gifted Collections, I would like to place an order.',
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-md border border-[#F68B1E] px-4 py-2 text-xs font-semibold text-[#F68B1E] hover:bg-[#F68B1E] hover:text-white transition-colors"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Chat on WhatsApp</span>
            </a>
          </div>

          <div className="space-y-3">
            <h3 className="font-display text-sm font-semibold text-white tracking-wide">
              Customer Service
            </h3>
            <ul className="space-y-2 text-sm text-neutral-400">
              <li>
                <Link to="/track-order" className="hover:text-[#F68B1E] transition-colors">
                  Track Your Order
                </Link>
              </li>
              <li>
                <Link to="/custom-cakes" className="hover:text-[#F68B1E] transition-colors">
                  Custom Cake Orders
                </Link>
              </li>
              <li>
                <Link to="/shop" className="hover:text-[#F68B1E] transition-colors">
                  Browse Full Catalog
                </Link>
              </li>
              <li>
                <Link to="/about" className="hover:text-[#F68B1E] transition-colors">
                  About Us
                </Link>
              </li>
              <li>
                <Link to="/contact" className="hover:text-[#F68B1E] transition-colors">
                  Contact &amp; Directions
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="font-display text-sm font-semibold text-white tracking-wide">
              Visit Our Auchi Store
            </h3>
            <ul className="space-y-3 text-sm text-neutral-400">
              <li className="flex items-start gap-2.5">
                <MapPin className="h-4 w-4 text-[#F68B1E] shrink-0 mt-0.5" />
                <span>{STORE_ADDRESS}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="h-4 w-4 text-[#F68B1E] shrink-0 mt-0.5" />
                <span>{STORE_HOURS}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 text-[#F68B1E] shrink-0" />
                <a
                  href={`tel:${config.storePhone.replace(/\s+/g, '')}`}
                  className="hover:text-white transition-colors tabular-nums"
                >
                  {config.storePhone}
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="font-display text-sm font-semibold text-white tracking-wide">
              How to Order &amp; Pay
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-neutral-200">
              <span className="rounded border border-white/20 bg-white/5 px-2.5 py-1">
                Paystack Online
              </span>
              <span className="rounded border border-white/20 bg-white/5 px-2.5 py-1">
                Order via WhatsApp
              </span>
              <span className="rounded border border-white/20 bg-white/5 px-2.5 py-1">
                Bank Transfer
              </span>
              <span className="rounded border border-white/20 bg-white/5 px-2.5 py-1">
                Pay on Pickup
              </span>
            </div>
            <p className="text-xs text-neutral-400 pt-1">
              Same-day dispatch across Auchi. Reliable 1–3 business day courier delivery
              to Benin City, Abuja, Lagos &amp; nationwide.
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-neutral-400 sm:flex-row">
          <div className="flex flex-col items-center gap-1 sm:flex-row sm:gap-2.5">
            <p>
              &copy; {new Date().getFullYear()} Hosanna Bakery &amp; Gifted Collections. All rights reserved.
            </p>
            <span aria-hidden="true" className="hidden text-neutral-600 sm:inline">
              &middot;
            </span>
            <p className="text-amber-200/80 font-medium">
              Preview Prototype — For Management Review
            </p>
          </div>
          <Link
            to="/admin"
            className="text-neutral-500 hover:text-neutral-200 transition-colors"
          >
            Staff Admin
          </Link>
        </div>
      </div>
    </footer>
  );
}
