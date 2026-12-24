import { useState, type FormEvent } from 'react';
import { CakeSlice, CheckCircle2, MessageCircle } from 'lucide-react';
import { ProductImage } from '../components/ProductImage';
import { useStore } from '../context/StoreContext';
import { CAKE_FLAVORS, CAKE_SIZES, HERO_IMAGES } from '../lib/constants';
import { buildWhatsAppLink } from '../lib/format';

export function CustomCakesPage() {
  const { config, showToast } = useStore();

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [size, setSize] = useState<string>(CAKE_SIZES[1]);
  const [flavor, setFlavor] = useState<string>(CAKE_FLAVORS[0]);
  const [tiers, setTiers] = useState(1);
  const [inscription, setInscription] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [fulfillmentDate, setFulfillmentDate] = useState('');
  const [fulfillmentType, setFulfillmentType] = useState<'pickup' | 'delivery'>('pickup');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/cake-inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerEmail,
          size,
          flavor,
          tiers: Number(tiers),
          inscription,
          eventDate,
          fulfillmentDate,
          fulfillmentType,
          notes,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not submit your cake inquiry.');
      }
      setSubmittedRef(data.inquiry?.referenceCode || 'CAKE-OK');
      showToast('Custom cake request saved! Our bakers will contact you with a quote.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappSummary = `Hello Hosanna Bakery & Gifted Collections! I submitted a custom cake request (Ref: ${submittedRef}).
Size: ${size}
Flavor: ${flavor}
Tiers: ${tiers}
Inscription: ${inscription || 'None'}
Event Date: ${eventDate}
${fulfillmentType === 'pickup' ? 'Pickup' : 'Delivery'} Date: ${fulfillmentDate}
Name: ${customerName} (${customerPhone})`;

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-5 space-y-4">
          <div className="overflow-hidden rounded-lg bg-white shadow-sm">
            <div className="aspect-[16/10] overflow-hidden">
              <ProductImage
                src={HERO_IMAGES.cake}
                alt="Custom two-tier celebration cake from Hosanna Bakery"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="p-6 space-y-3">
              <div className="inline-flex items-center gap-2 text-[#F68B1E] text-xs font-semibold">
                <CakeSlice className="h-4 w-4" />
                <span>Bespoke Patisserie Studio</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#282828]">
                Custom Celebration Cakes
              </h1>
              <p className="text-sm text-neutral-600 leading-relaxed">
                Birthdays, weddings, anniversaries, graduations, and corporate milestones —
                share your design details below and our bakers in Auchi will prepare a tailored
                quote within a few hours.
              </p>
              <ul className="space-y-1.5 text-sm text-neutral-600 pt-2 border-t border-neutral-100">
                <li>· Minimum 24 hrs notice for single-tier buttercream cakes</li>
                <li>· 48–72 hrs notice recommended for multi-tier wedding cakes</li>
                <li>· Local Auchi pickup (Free) or safe doorstep delivery</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-lg bg-white p-6 sm:p-8 shadow-sm">
          {submittedRef ? (
            <div className="py-10 text-center space-y-4">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <h2 className="font-display text-2xl font-bold text-[#282828]">
                Cake Request Received
              </h2>
              <p className="text-sm text-neutral-600 max-w-md mx-auto">
                Your inquiry reference is{' '}
                <strong className="text-[#282828] tabular-nums">{submittedRef}</strong>. Our
                cake team will review your specifications and send pricing via phone or WhatsApp.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <a
                  href={buildWhatsAppLink(config.whatsappNumber, whatsappSummary)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>CONFIRM DETAILS ON WHATSAPP</span>
                </a>
                <button
                  type="button"
                  onClick={() => setSubmittedRef(null)}
                  className="inline-flex h-11 items-center rounded-md border border-neutral-300 px-5 text-xs font-semibold text-[#282828] hover:bg-neutral-100 cursor-pointer"
                >
                  Submit Another Request
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <h2 className="font-display text-xl font-bold text-[#282828]">
                Request a Custom Cake Quote
              </h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Your name"
                    className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Phone / WhatsApp Number *
                  </label>
                  <input
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="080..."
                    className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Email Address (optional)
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Cake Size *
                  </label>
                  <select
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                    className="h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  >
                    {CAKE_SIZES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Number of Tiers *
                  </label>
                  <select
                    value={tiers}
                    onChange={(e) => setTiers(Number(e.target.value))}
                    className="h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  >
                    {[1, 2, 3, 4, 5].map((t) => (
                      <option key={t} value={t}>
                        {t} {t === 1 ? 'Tier' : 'Tiers'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Primary Flavor *
                  </label>
                  <select
                    value={flavor}
                    onChange={(e) => setFlavor(e.target.value)}
                    className="h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  >
                    {CAKE_FLAVORS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Cake Inscription Text
                  </label>
                  <input
                    value={inscription}
                    onChange={(e) => setInscription(e.target.value)}
                    placeholder="e.g., Happy 30th Birthday Ada!"
                    className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Event Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Pickup / Delivery Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={fulfillmentDate}
                    onChange={(e) => setFulfillmentDate(e.target.value)}
                    className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Fulfillment
                  </label>
                  <select
                    value={fulfillmentType}
                    onChange={(e) =>
                      setFulfillmentType(e.target.value as 'pickup' | 'delivery')
                    }
                    className="h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  >
                    <option value="pickup">Auchi Store Pickup (Free)</option>
                    <option value="delivery">Delivery (Quote Added)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Colors, Theme &amp; Special Notes
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Share frosting colors, toppers, dietary notes, or reference style..."
                  className="w-full rounded-md border border-neutral-300 p-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="h-12 w-full rounded-md bg-[#F68B1E] text-sm font-semibold tracking-wide text-white shadow-sm hover:bg-[#E0760C] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? 'SUBMITTING REQUEST...' : 'SUBMIT CUSTOM CAKE REQUEST'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
