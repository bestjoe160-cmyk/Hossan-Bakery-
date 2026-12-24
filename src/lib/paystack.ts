export interface PaystackSuccessResponse {
  reference: string;
  trans?: string;
  status?: string;
  message?: string;
  transaction?: string;
}

export interface PaystackCustomField {
  display_name: string;
  variable_name: string;
  value: string;
}

export interface PaystackSetupOptions {
  key: string;
  email: string;
  amount: number; // in Kobo (Naira * 100)
  currency: 'NGN';
  ref: string;
  metadata?: {
    custom_fields?: PaystackCustomField[];
  };
  callback: (response: PaystackSuccessResponse) => void;
  onClose: () => void;
}

interface PaystackHandler {
  openIframe: () => void;
}

interface PaystackPopGlobal {
  setup: (options: PaystackSetupOptions) => PaystackHandler;
}

declare global {
  interface Window {
    PaystackPop?: PaystackPopGlobal;
  }
}

export const PAYSTACK_SCRIPT_URL = 'https://js.paystack.co/v1/inline.js';

export function nairaToKobo(amountNgn: number): number {
  return Math.max(0, Math.round(amountNgn * 100));
}

export function generatePaystackReference(prefix = 'HSN'): string {
  const bytes = new Uint8Array(4);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const randomHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `${prefix}-${Date.now()}-${randomHex}`;
}

export function isPlaceholderPaystackKey(key: string): boolean {
  const trimmed = key.trim();
  return !trimmed || trimmed === 'pk_test_YOUR_PUBLIC_KEY' || trimmed.includes('YOUR_PUBLIC_KEY');
}

export function ensurePaystackScriptLoaded(): Promise<PaystackPopGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Paystack checkout is only available in the browser.'));
  }
  if (window.PaystackPop) {
    return Promise.resolve(window.PaystackPop);
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${PAYSTACK_SCRIPT_URL}"]`,
    );

    const onReady = () => {
      if (window.PaystackPop) {
        resolve(window.PaystackPop);
      } else {
        reject(new Error('Paystack checkout loaded without PaystackPop.'));
      }
    };

    const onError = () => {
      reject(new Error('Unable to load Paystack Inline checkout. Please check your connection and try again.'));
    };

    if (existing) {
      // Wait briefly in case defer script is finishing execution
      const timeoutId = window.setTimeout(() => {
        if (window.PaystackPop) onReady();
        else onError();
      }, 6000);
      existing.addEventListener(
        'load',
        () => {
          window.clearTimeout(timeoutId);
          onReady();
        },
        { once: true },
      );
      existing.addEventListener(
        'error',
        () => {
          window.clearTimeout(timeoutId);
          onError();
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = PAYSTACK_SCRIPT_URL;
    script.async = true;
    script.onload = onReady;
    script.onerror = onError;
    document.head.appendChild(script);
  });
}
