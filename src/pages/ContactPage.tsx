import { useState, type FormEvent } from 'react';
import { MapPin, Clock, Phone, MessageCircle, CheckCircle2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { STORE_ADDRESS, STORE_HOURS } from '../lib/constants';
import { buildWhatsAppLink } from '../lib/format';

export function ContactPage() {
  const { config, showToast } = useStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('Order Inquiry');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, subject, message }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Could not send message.');
      }
      setSent(true);
      setName('');
      setEmail('');
      setPhone('');
      setMessage('');
      showToast('Message received! Our Auchi team will reach out shortly.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send message.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8">
      <div className="mb-6">
        <h1 className="font-display text-3xl font-bold text-[#282828]">
          Contact &amp; Store Location
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Questions about same-day Auchi dispatch, corporate hampers, or custom cakes? Reach our team anytime.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-lg bg-white p-6 shadow-sm space-y-5">
            <div className="flex items-start gap-3">
              <MapPin className="h-5 w-5 text-[#F68B1E] shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-sm font-bold text-[#282828]">
                  Physical Address
                </h2>
                <p className="mt-0.5 text-sm text-neutral-600">{STORE_ADDRESS}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Clock className="h-5 w-5 text-[#F68B1E] shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-sm font-bold text-[#282828]">
                  Opening Hours
                </h2>
                <p className="mt-0.5 text-sm text-neutral-600">{STORE_HOURS}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Phone className="h-5 w-5 text-[#F68B1E] shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-sm font-bold text-[#282828]">
                  Order Phone Line
                </h2>
                <a
                  href={`tel:${config.storePhone.replace(/\s+/g, '')}`}
                  className="mt-0.5 inline-block text-sm font-medium text-[#F68B1E] hover:underline tabular-nums"
                >
                  {config.storePhone}
                </a>
              </div>
            </div>

            <a
              href={buildWhatsAppLink(
                config.whatsappNumber,
                'Hello Hosanna Bakery & Gifted Collections, I have a question from your website.',
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
            >
              <MessageCircle className="h-4 w-4" />
              <span>CHAT WITH US ON WHATSAPP</span>
            </a>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-lg bg-white p-6 shadow-sm">
          {sent ? (
            <div className="py-12 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <h2 className="font-display text-xl font-bold text-[#282828]">
                Thank You for Reaching Out
              </h2>
              <p className="text-sm text-neutral-600 max-w-md mx-auto">
                Your inquiry has been saved. Our staff in Auchi will respond promptly via email or phone.
              </p>
              <button
                type="button"
                onClick={() => setSent(false)}
                className="mt-2 rounded-md bg-[#F68B1E] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#E0760C] cursor-pointer"
              >
                SEND ANOTHER MESSAGE
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <h2 className="font-display text-lg font-bold text-[#282828]">
                Send Us a Message
              </h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="080..."
                    className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Subject
                  </label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  >
                    <option>Order Inquiry</option>
                    <option>Bulk / Corporate Hampers</option>
                    <option>Custom Cakes &amp; Events</option>
                    <option>Delivery &amp; Tracking</option>
                    <option>General Feedback</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Message *
                </label>
                <textarea
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us how we can help..."
                  className="w-full rounded-md border border-neutral-300 p-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="h-11 w-full sm:w-auto rounded-md bg-[#F68B1E] px-7 text-xs font-semibold tracking-wide text-white hover:bg-[#E0760C] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? 'SENDING...' : 'SEND MESSAGE'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
