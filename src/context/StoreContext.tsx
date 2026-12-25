import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  type ReactNode,
} from 'react';
import type { CartItem, Product, StorePublicConfig } from '../lib/types';
import { PAYSTACK_PUBLIC_KEY, STORE_PHONE, WHATSAPP_NUMBER } from '../lib/constants';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'error';
}

interface StoreContextValue {
  cart: CartItem[];
  wishlist: number[];
  cartCount: number;
  cartSubtotalNgn: number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  addToCart: (product: Product, quantity?: number) => void;
  updateCartQty: (productId: number, quantity: number) => void;
  removeFromCart: (productId: number) => void;
  clearCart: () => void;
  toggleWishlist: (productId: number, productName?: string) => void;
  isWishlisted: (productId: number) => boolean;
  showToast: (text: string, tone?: 'success' | 'info' | 'error') => void;
  config: StorePublicConfig;
}

const CART_STORAGE_KEY = 'hosanna_cart_v1';
const WISHLIST_STORAGE_KEY = 'hosanna_wishlist_v1';

const StoreContext = createContext<StoreContextValue | null>(null);

function loadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>(() => loadStorage<CartItem[]>(CART_STORAGE_KEY, []));
  const [wishlist, setWishlist] = useState<number[]>(() =>
    loadStorage<number[]>(WISHLIST_STORAGE_KEY, []),
  );
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [config, setConfig] = useState<StorePublicConfig>({
    whatsappNumber: WHATSAPP_NUMBER,
    storePhone: STORE_PHONE,
    paystackPublicKey: PAYSTACK_PUBLIC_KEY,
    paystackServerVerifyConfigured: false,
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
    } catch {
      // ignore storage quota errors
    }
  }, [wishlist]);

  useEffect(() => {
    let active = true;
    fetch('/api/config', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setConfig({
            whatsappNumber: data.whatsappNumber || WHATSAPP_NUMBER,
            storePhone: data.storePhone || STORE_PHONE,
            paystackPublicKey: data.paystackPublicKey || PAYSTACK_PUBLIC_KEY,
            paystackServerVerifyConfigured: Boolean(data.paystackServerVerifyConfigured),
          });
        }
      })
      .catch(() => {
        // fallback to defaults
      });
    return () => {
      active = false;
    };
  }, []);

  const showToast = useCallback(
    (text: string, tone: 'success' | 'info' | 'error' = 'success') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3000);
    },
    [],
  );

  const addToCart = useCallback(
    (product: Product, quantity = 1) => {
      if (!product.inStock) {
        showToast(`${product.name} is currently out of stock.`, 'error');
        return;
      }
      setCart((prev) => {
        const existing = prev.find((item) => item.productId === product.id);
        if (existing) {
          return prev.map((item) =>
            item.productId === product.id
              ? { ...item, quantity: Math.min(50, item.quantity + quantity) }
              : item,
          );
        }
        return [
          ...prev,
          {
            productId: product.id,
            slug: product.slug,
            name: product.name,
            category: product.category,
            priceNgn: product.priceNgn,
            imageUrl: product.imageUrl,
            quantity: Math.min(50, quantity),
          },
        ];
      });
      showToast(`Added "${product.name}" to your cart`);
    },
    [showToast],
  );

  const updateCartQty = useCallback((productId: number, quantity: number) => {
    if (quantity <= 0) {
      setCart((prev) => prev.filter((item) => item.productId !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((item) =>
        item.productId === productId
          ? { ...item, quantity: Math.min(50, quantity) }
          : item,
      ),
    );
  }, []);

  const removeFromCart = useCallback((productId: number) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const toggleWishlist = useCallback(
    (productId: number, productName?: string) => {
      setWishlist((prev) => {
        const exists = prev.includes(productId);
        if (exists) {
          showToast(productName ? `Removed ${productName} from Wishlist` : 'Removed from Wishlist', 'info');
          return prev.filter((id) => id !== productId);
        }
        showToast(productName ? `Saved ${productName} to Wishlist` : 'Saved to Wishlist');
        return [...prev, productId];
      });
    },
    [showToast],
  );

  const isWishlisted = useCallback(
    (productId: number) => wishlist.includes(productId),
    [wishlist],
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );

  const cartSubtotalNgn = useMemo(
    () => cart.reduce((sum, item) => sum + item.priceNgn * item.quantity, 0),
    [cart],
  );

  const value = useMemo(
    () => ({
      cart,
      wishlist,
      cartCount,
      cartSubtotalNgn,
      isCartOpen,
      setIsCartOpen,
      addToCart,
      updateCartQty,
      removeFromCart,
      clearCart,
      toggleWishlist,
      isWishlisted,
      showToast,
      config,
    }),
    [
      cart,
      wishlist,
      cartCount,
      cartSubtotalNgn,
      isCartOpen,
      addToCart,
      updateCartQty,
      removeFromCart,
      clearCart,
      toggleWishlist,
      isWishlisted,
      showToast,
      config,
    ],
  );

  return (
    <StoreContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-xs w-full pointer-events-none"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto rounded-lg px-4 py-3 text-sm font-medium shadow-lg transition-all ${
                toast.tone === 'error'
                  ? 'bg-red-700 text-white'
                  : toast.tone === 'info'
                    ? 'bg-[#282828] text-white'
                    : 'bg-[#282828] text-white border border-[#F68B1E]/40'
              }`}
            >
              {toast.text}
            </div>
          ))}
        </div>
      )}
    </StoreContext.Provider>
  );
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
