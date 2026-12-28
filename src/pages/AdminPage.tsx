import { useEffect, useState, useCallback, useRef, type ChangeEvent, type FormEvent } from 'react';
import {
  Lock,
  LogOut,
  Package,
  CakeSlice,
  ShoppingBag,
  BarChart3,
  Plus,
  Trash2,
  Pencil,
  Upload,
  MessageCircle,
  X,
  Eye,
  EyeOff,
  Printer,
  Archive,
  RotateCcw,
  Download,
  Star,
  Mail,
  CheckCircle2,
} from 'lucide-react';
import { ProductImage } from '../components/ProductImage';
import { PrintableReceipt } from '../components/PrintableReceipt';
import { AdminLiveSupport } from '../components/AdminLiveSupport';
import { AdminFeedbackTab } from '../components/AdminFeedbackTab';
import { useStore } from '../context/StoreContext';
import {
  CATEGORIES,
  HERO_IMAGES,
  ORDER_STATUS_STEPS,
} from '../lib/constants';
import { buildWhatsAppLink, formatNaira, formatShortDate } from '../lib/format';
import {
  SALES_DATE_RANGE_OPTIONS,
  buildCustomerStatusWhatsAppUrl,
  downloadSalesReportCsv,
  filterOrdersByDateRange,
  type SalesDateRange,
} from '../lib/adminOrderTools';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { playChatChime } from '../lib/sound';
import type {
  AdminOverview,
  CakeInquiryRecord,
  ChatSessionRecord,
  OrderRecord,
  Product,
  DeliveryZone,
} from '../lib/types';
import {
  compressImage,
  fileToDataUrl,
  formatFileSizeKb,
} from '../utils/compressImage';

type AdminTab = 'orders' | 'support' | 'feedback' | 'cakes' | 'products' | 'overview';

interface ProductFormState {
  id: number | null;
  name: string;
  category: string;
  description: string;
  priceNgn: string;
  comparePriceNgn: string;
  imageUrl: string;
  badge: string;
  inStock: boolean;
  featured: boolean;
  isFlashSale: boolean;
  stockCount: string;
  isPerishable: boolean;
  deliveryZone: DeliveryZone;
}

const EMPTY_FORM: ProductFormState = {
  id: null,
  name: '',
  category: CATEGORIES[0],
  description: '',
  priceNgn: '',
  comparePriceNgn: '',
  imageUrl: HERO_IMAGES.bakery,
  badge: '',
  inStock: true,
  featured: true,
  isFlashSale: false,
  stockCount: '20',
  isPerishable: false,
  deliveryZone: 'worldwide',
};

export function AdminPage() {
  const { showToast } = useStore();

  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [checkingStatus, setCheckingStatus] = useState(true);

  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('orders');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [inquiries, setInquiries] = useState<CakeInquiryRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [showProductForm, setShowProductForm] = useState(false);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [savingProduct, setSavingProduct] = useState(false);
  const [uploadStage, setUploadStage] = useState<'idle' | 'optimizing' | 'uploading'>('idle');
  const uploadingImage = uploadStage !== 'idle';
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<OrderRecord | null>(null);
  const [orderView, setOrderView] = useState<'active' | 'archived'>('active');
  const [archiveTarget, setArchiveTarget] = useState<OrderRecord | null>(null);
  const [archivingId, setArchivingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OrderRecord | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<number | null>(null);
  const [clearScope, setClearScope] = useState<'archived' | 'all' | null>(null);
  const [clearConfirmed, setClearConfirmed] = useState(false);
  const [clearingOrders, setClearingOrders] = useState(false);
  const [dateRange, setDateRange] = useState<SalesDateRange>('all');
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const activeTabRef = useRef<AdminTab>(activeTab);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const handleUnauthorized = useCallback(() => {
    void supabase?.auth.signOut();
    setSessionToken(null);
    setAdminEmail('');
    setShowProductForm(false);
    setArchiveTarget(null);
    setDeleteTarget(null);
    setClearScope(null);
    setClearConfirmed(false);
    setAuthError('Your session expired. Please sign in with your email and password again.');
  }, []);

  const openAddProductModal = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setUploadError('');
    setUploadSuccess('');
    setShowProductForm(true);
  };

  const openEditProductModal = (prod: Product) => {
    setForm({
      id: prod.id,
      name: prod.name,
      category: prod.category,
      description: prod.description,
      priceNgn: String(prod.priceNgn),
      comparePriceNgn: prod.comparePriceNgn ? String(prod.comparePriceNgn) : '',
      imageUrl: prod.imageUrl,
      badge: prod.badge || '',
      inStock: prod.inStock,
      featured: prod.featured,
      isFlashSale: prod.isFlashSale,
      stockCount: String(prod.stockCount ?? 20),
      isPerishable: Boolean(prod.isPerishable),
      deliveryZone:
        prod.deliveryZone === 'auchi_only' || prod.deliveryZone === 'edo_state'
          ? prod.deliveryZone
          : 'worldwide',
    });
    setFormError('');
    setUploadError('');
    setUploadSuccess('');
    setShowProductForm(true);
  };

  const closeProductModal = useCallback(() => {
    if (savingProduct || uploadingImage) return;
    setShowProductForm(false);
    setFormError('');
    setUploadError('');
    setUploadSuccess('');
  }, [savingProduct, uploadingImage]);

  useEffect(() => {
    if (!showProductForm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeProductModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showProductForm, closeProductModal]);

  const adminFetch = useCallback(
    async (input: string, init: RequestInit = {}, overrideToken?: string) => {
      const token = overrideToken ?? sessionToken;
      if (!token) {
        throw new Error('Please unlock the admin dashboard first.');
      }
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${token}`);
      if (typeof init.body === 'string' && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(input, { cache: 'no-store', ...init, headers });
    },
    [sessionToken],
  );

  const loadAllAdminData = useCallback(
    async (overrideToken?: string) => {
      setLoadingData(true);
      try {
        const [ovRes, ordRes, inqRes, prodRes] = await Promise.all([
          adminFetch('/api/admin/overview', {}, overrideToken),
          adminFetch('/api/admin/orders', {}, overrideToken),
          adminFetch('/api/admin/cake-inquiries', {}, overrideToken),
          adminFetch('/api/admin/products', {}, overrideToken),
        ]);
        if (
          ovRes.status === 401 ||
          ordRes.status === 401 ||
          inqRes.status === 401 ||
          prodRes.status === 401
        ) {
          void supabase?.auth.signOut();
          setSessionToken(null);
          setAdminEmail('');
          setAuthError('Your session expired. Please sign in again.');
          return;
        }
        if (
          ovRes.status === 403 ||
          ordRes.status === 403 ||
          inqRes.status === 403 ||
          prodRes.status === 403
        ) {
          const denied = await ovRes.json().catch(() => null);
          void supabase?.auth.signOut();
          setSessionToken(null);
          setAdminEmail('');
          setAuthError(
            denied?.error || 'This account is not authorized to access the Admin Dashboard.',
          );
          return;
        }
        if (ovRes.ok) setOverview((await ovRes.json()).overview);
        if (ordRes.ok) setOrders((await ordRes.json()).orders || []);
        if (inqRes.ok) setInquiries((await inqRes.json()).inquiries || []);
        if (prodRes.ok) setProducts((await prodRes.json()).products || []);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load admin data.');
      } finally {
        setLoadingData(false);
      }
    },
    [adminFetch],
  );

  const loadAllAdminDataRef = useRef(loadAllAdminData);
  useEffect(() => {
    loadAllAdminDataRef.current = loadAllAdminData;
  }, [loadAllAdminData]);

  // Restore persisted Supabase Auth session and subscribe to auth state changes
  useEffect(() => {
    const client = supabase;
    if (!client) {
      setCheckingStatus(false);
      setAuthError(
        'Supabase Auth is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment variables.',
      );
      return;
    }

    let active = true;

    client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setAuthError('Unable to restore your admin session. Please sign in again.');
          return;
        }
        const session = data.session;
        if (session?.access_token) {
          setSessionToken(session.access_token);
          setAdminEmail(session.user?.email || '');
          setAuthError('');
          void loadAllAdminDataRef.current(session.access_token);
        }
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });

    const { data: authListener } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (session?.access_token) {
        setSessionToken(session.access_token);
        setAdminEmail(session.user?.email || '');
        if (event === 'SIGNED_IN') {
          setAuthError('');
          void loadAllAdminDataRef.current(session.access_token);
        }
      } else {
        setSessionToken(null);
        setAdminEmail('');
        setOrders([]);
        setInquiries([]);
        setProducts([]);
        setOverview(null);
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Keep Live Support unread badge & alert chime active across all admin tabs
  useEffect(() => {
    if (!sessionToken) {
      setUnreadChatCount(0);
      return;
    }

    let cancelled = false;
    const refreshUnread = async () => {
      try {
        const res = await adminFetch('/api/admin/chat/sessions');
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { sessions?: ChatSessionRecord[] };
        const total = (data.sessions || []).reduce(
          (sum, s) => sum + (s.unreadAdmin || 0),
          0,
        );
        if (!cancelled) setUnreadChatCount(total);
      } catch {
        // Ignore if chat tables haven't been created yet
      }
    };

    void refreshUnread();

    if (!supabase) {
      return () => {
        cancelled = true;
      };
    }

    const channel = supabase
      .channel('admin-live-support-badge')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
        },
        (payload) => {
          const row = payload.new as { sender_role?: string };
          if (activeTabRef.current !== 'support') {
            if (row?.sender_role === 'customer') {
              playChatChime('admin');
            }
            void refreshUnread();
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_sessions',
        },
        () => {
          if (activeTabRef.current !== 'support') {
            void refreshUnread();
          }
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase?.removeChannel(channel);
    };
  }, [sessionToken, adminFetch]);

  const handleSignInSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');

    const client = supabase;
    if (!client) {
      setAuthError('Supabase Auth is not configured on this deployment.');
      return;
    }

    const email = emailInput.trim();
    if (!email || !email.includes('@')) {
      setAuthError('Please enter a valid admin email address.');
      return;
    }
    if (passwordInput.length < 6) {
      setAuthError('Please enter your password (at least 6 characters).');
      return;
    }

    setSigningIn(true);
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password: passwordInput,
      });
      if (error || !data.session?.access_token) {
        throw new Error(error?.message || 'Invalid email or password. Please try again.');
      }

      setPasswordInput('');
      setSessionToken(data.session.access_token);
      setAdminEmail(data.user?.email || email);
      showToast('Signed in to Admin Dashboard.');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to sign in. Please check your credentials.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setSessionToken(null);
    setAdminEmail('');
    setOrders([]);
    setInquiries([]);
    setProducts([]);
    setOverview(null);
    setShowProductForm(false);
    setArchiveTarget(null);
    setDeleteTarget(null);
    setClearScope(null);
    setClearConfirmed(false);
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    showToast('Signed out of Admin Dashboard.');
  };

  const handleUpdateOrder = async (
    orderId: number,
    patch: { trackingStatus?: string; paymentStatus?: string; archived?: boolean },
    successMessage?: string,
  ): Promise<boolean> => {
    try {
      const res = await adminFetch(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return false;
      }
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || 'Unable to update order status.');
      }
      const updated: OrderRecord = (await res.json()).order;
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      const ovRes = await adminFetch('/api/admin/overview');
      if (ovRes.ok) setOverview((await ovRes.json()).overview);
      showToast(successMessage || `Order ${updated.trackingId} updated.`);
      return true;
    } catch (err) {
      const message =
        err instanceof Error && err.message ? err.message : 'Unable to update order status.';
      showToast(message, 'error');
      return false;
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    const target = archiveTarget;
    setArchivingId(target.id);
    try {
      const ok = await handleUpdateOrder(
        target.id,
        { archived: true },
        `Order ${target.trackingId} moved to Archived.`,
      );
      if (ok) {
        setArchiveTarget(null);
      }
    } finally {
      setArchivingId(null);
    }
  };

  const handleRestoreOrder = async (order: OrderRecord) => {
    setArchivingId(order.id);
    try {
      await handleUpdateOrder(
        order.id,
        { archived: false },
        `Order ${order.trackingId} restored to Active Orders.`,
      );
    } finally {
      setArchivingId(null);
    }
  };

  const handleConfirmDeleteOrder = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeletingOrderId(target.id);
    try {
      const res = await adminFetch(`/api/admin/orders/${target.id}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || 'Unable to permanently delete order.');
      }
      setOrders((prev) => prev.filter((o) => o.id !== target.id));
      const ovRes = await adminFetch('/api/admin/overview');
      if (ovRes.ok) setOverview((await ovRes.json()).overview);
      setDeleteTarget(null);
      showToast(`Order ${target.trackingId} permanently deleted.`);
    } catch (err) {
      const message =
        err instanceof Error && err.message ? err.message : 'Unable to permanently delete order.';
      showToast(message, 'error');
    } finally {
      setDeletingOrderId(null);
    }
  };

  const openClearModal = (scope: 'archived' | 'all') => {
    setClearConfirmed(false);
    setClearScope(scope);
  };

  const handleConfirmClearOrders = async () => {
    if (!clearScope || !clearConfirmed) return;
    const scope = clearScope;
    setClearingOrders(true);
    try {
      const res = await adminFetch(`/api/admin/orders?scope=${scope}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || 'Unable to clear orders.');
      }
      const data = (await res.json()) as { deletedCount?: number };
      const count = data.deletedCount ?? 0;
      if (scope === 'all') {
        setOrders([]);
        setOrderView('active');
      } else {
        setOrders((prev) => prev.filter((o) => !o.archived));
      }
      const ovRes = await adminFetch('/api/admin/overview');
      if (ovRes.ok) setOverview((await ovRes.json()).overview);
      setClearScope(null);
      setClearConfirmed(false);
      showToast(
        scope === 'all'
          ? `Cleared ${count} order${count === 1 ? '' : 's'} (active & archived).`
          : `Cleared ${count} archived order${count === 1 ? '' : 's'}.`,
      );
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : 'Unable to clear orders.';
      showToast(message, 'error');
    } finally {
      setClearingOrders(false);
    }
  };

  const handleUpdateInquiry = async (inquiryId: number, status: string) => {
    try {
      const res = await adminFetch(`/api/admin/cake-inquiries/${inquiryId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Update failed');
      const updated: CakeInquiryRecord = (await res.json()).inquiry;
      setInquiries((prev) => prev.map((i) => (i.id === inquiryId ? updated : i)));
      const ovRes = await adminFetch('/api/admin/overview');
      if (ovRes.ok) setOverview((await ovRes.json()).overview);
      showToast(`Cake request ${updated.referenceCode} marked ${status}.`);
    } catch {
      showToast('Unable to update cake request.', 'error');
    }
  };

  const handleToggleStock = async (product: Product) => {
    try {
      const res = await adminFetch(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ inStock: !product.inStock }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Toggle failed');
      const updated: Product = (await res.json()).product;
      setProducts((prev) => prev.map((p) => (p.id === product.id ? updated : p)));
      const ovRes = await adminFetch('/api/admin/overview');
      if (ovRes.ok) setOverview((await ovRes.json()).overview);
      showToast(`${updated.name} marked ${updated.inStock ? 'In Stock' : 'Sold Out'}.`);
    } catch {
      showToast('Could not update stock status.', 'error');
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    try {
      const res = await adminFetch(`/api/admin/products/${product.id}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Delete failed');
      setProducts((prev) => prev.filter((p) => p.id !== product.id));
      setConfirmDeleteId(null);
      const ovRes = await adminFetch('/api/admin/overview');
      if (ovRes.ok) setOverview((await ovRes.json()).overview);
      showToast(`Deleted "${product.name}".`, 'info');
    } catch {
      showToast('Could not delete product.', 'error');
    }
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same photo always triggers onChange
    e.target.value = '';
    if (!file) return;
    setUploadError('');
    setUploadSuccess('');

    setUploadStage('optimizing');
    try {
      const optimized = await compressImage(file);

      setUploadStage('uploading');
      const dataUrl = await fileToDataUrl(optimized.file);

      const res = await adminFetch('/api/admin/upload-image', {
        method: 'POST',
        body: JSON.stringify({
          fileName: optimized.file.name,
          mimeType: optimized.mimeType,
          dataBase64: dataUrl,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error(payload?.error || 'Upload failed.');
      const uploadedUrl = String(payload.url || '');
      if (!uploadedUrl) throw new Error('Upload completed without an image URL.');
      setForm((prev) => ({ ...prev, imageUrl: uploadedUrl }));

      const sizeLabel = formatFileSizeKb(optimized.compressedSizeBytes);
      const formatLabel = optimized.mimeType === 'image/webp' ? 'WebP' : 'original format';
      setUploadSuccess(
        optimized.wasFallback
          ? `Uploaded ${formatLabel} (${sizeLabel}) — click Save Product to publish.`
          : `Optimized to ${sizeLabel} WebP and uploaded — click Save Product to publish.`,
      );
      showToast(
        optimized.wasFallback
          ? `Product photo uploaded (${sizeLabel}).`
          : `Product photo optimized to ${sizeLabel} WebP and uploaded.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadStage('idle');
    }
  };

  const parseWholeNaira = (raw: string): number | null => {
    const cleaned = raw.replace(/[₦,\s]/g, '').trim();
    if (!cleaned) return null;
    const num = Number(cleaned);
    if (!Number.isFinite(num)) return NaN;
    return Math.round(num);
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (uploadingImage) return;
    setFormError('');

    const parsedPrice = parseWholeNaira(form.priceNgn);
    if (parsedPrice === null || Number.isNaN(parsedPrice) || parsedPrice < 1) {
      setFormError('Please enter a valid selling price (e.g., 1500).');
      return;
    }

    const parsedCompare = parseWholeNaira(form.comparePriceNgn);
    if (Number.isNaN(parsedCompare) || (parsedCompare !== null && parsedCompare < 0)) {
      setFormError('Compare price must be a valid Naira amount or left empty.');
      return;
    }
    const cleanCompare = parsedCompare && parsedCompare > 0 ? parsedCompare : null;

    if (form.name.trim().length < 2) {
      setFormError('Product name must be at least 2 characters.');
      return;
    }
    if (form.description.trim().length < 2) {
      setFormError('Please enter a short description (at least 2 characters).');
      return;
    }
    if (!form.imageUrl.trim()) {
      setFormError('Please provide a photo URL or upload a product photo.');
      return;
    }

    setSavingProduct(true);
    try {
      const payload = {
        name: form.name.trim(),
        category: form.category,
        description: form.description.trim(),
        priceNgn: parsedPrice,
        comparePriceNgn: cleanCompare,
        imageUrl: form.imageUrl.trim(),
        badge: form.badge.trim() || null,
        inStock: form.inStock,
        featured: form.featured,
        isFlashSale: form.isFlashSale,
        stockCount: Math.max(0, Math.round(Number(form.stockCount) || 0)),
        isPerishable: form.isPerishable,
        deliveryZone: form.deliveryZone,
      };
      const isEdit = form.id !== null;
      const res = await adminFetch(
        isEdit ? `/api/admin/products/${form.id}` : '/api/admin/products',
        {
          method: isEdit ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json().catch(() => null);
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error(data?.error || 'Could not save product.');
      const saved: Product = data.product;
      setProducts((prev) =>
        isEdit ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev],
      );
      setShowProductForm(false);
      setForm(EMPTY_FORM);
      setFormError('');
      setUploadError('');
      setUploadSuccess('');
      const ovRes = await adminFetch('/api/admin/overview');
      if (ovRes.ok) setOverview((await ovRes.json()).overview);
      showToast(isEdit ? 'Product updated.' : 'Product added to store.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed.';
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  if (checkingStatus) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-16 text-center text-sm text-neutral-500">
        Loading admin access...
      </div>
    );
  }

  if (!sessionToken) {
    return (
      <div className="mx-auto max-w-sm px-4 py-16">
        <div className="rounded-lg bg-white p-7 shadow-sm space-y-5">
          <div className="text-center space-y-1.5">
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-orange-50 text-[#F68B1E]">
              <Lock className="h-5 w-5" />
            </span>
            <h1 className="font-display text-xl font-bold text-[#282828]">
              Admin Sign In
            </h1>
            <p className="text-xs text-neutral-500">
              Sign in with your Hosanna staff email and password to manage orders, feedback, and inventory.
            </p>
          </div>

          {!isSupabaseConfigured && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              Supabase environment variables are missing. Set <strong>VITE_SUPABASE_URL</strong> and <strong>VITE_SUPABASE_ANON_KEY</strong> to enable Admin sign-in.
            </div>
          )}

          {authError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {authError}
            </div>
          )}

          <form onSubmit={handleSignInSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-semibold text-neutral-700 mb-1"
              >
                Admin Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="email"
                  autoFocus
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11 w-full rounded-md border border-neutral-300 pl-9 pr-3.5 text-sm focus:border-[#F68B1E] focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/25"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-neutral-700 mb-1"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter password"
                  className="h-11 w-full rounded-md border border-neutral-300 px-3.5 pr-10 text-sm focus:border-[#F68B1E] focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={signingIn || !isSupabaseConfigured}
              className="h-11 w-full rounded-md bg-[#F68B1E] text-xs font-semibold tracking-wide text-white shadow-sm hover:bg-[#E0760C] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {signingIn ? 'SIGNING IN...' : 'SIGN IN TO DASHBOARD'}
            </button>
          </form>

          <p className="text-center text-[11px] text-neutral-400">
            Secured by Supabase Authentication. Manage staff accounts in your Supabase Auth dashboard.
          </p>
        </div>
      </div>
    );
  }

  const activeOrders = orders.filter((o) => !o.archived);
  const archivedOrders = orders.filter((o) => Boolean(o.archived));
  const tabOrders = orderView === 'active' ? activeOrders : archivedOrders;
  const visibleOrders = filterOrdersByDateRange(tabOrders, dateRange);

  const handleExportSalesCsv = () => {
    if (visibleOrders.length === 0) {
      showToast('No orders match the selected date range to export.', 'error');
      return;
    }
    const filename = downloadSalesReportCsv(visibleOrders);
    showToast(`Downloaded ${filename} (${visibleOrders.length} order${visibleOrders.length === 1 ? '' : 's'}).`);
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof Package; badge?: number }> = [
    { id: 'orders', label: 'Orders & Tracking', icon: Package },
    { id: 'support', label: 'Live Support', icon: MessageCircle, badge: unreadChatCount },
    { id: 'feedback', label: 'Customer Feedback', icon: Star },
    { id: 'cakes', label: 'Custom Cake Requests', icon: CakeSlice },
    { id: 'products', label: 'Products & Inventory', icon: ShoppingBag },
    { id: 'overview', label: 'Sales Overview', icon: BarChart3 },
  ];

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 space-y-5">
      {/* Admin Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-white px-5 py-4 shadow-sm">
        <div>
          <h1 className="font-display text-xl font-bold text-[#282828]">
            Hosanna Staff Admin Dashboard
          </h1>
          <p className="text-xs text-neutral-500">
            {adminEmail
              ? `Signed in as ${adminEmail}`
              : 'Manage orders, custom cake inquiries, and catalog inventory'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-neutral-300 px-3.5 text-xs font-semibold text-[#282828] hover:bg-neutral-100 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Logout</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-white p-1.5 shadow-sm hide-scrollbar">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#F68B1E] text-white'
                  : 'text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {Boolean(tab.badge && tab.badge > 0) && (
                <span
                  className={`inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
                    active ? 'bg-white text-[#F68B1E]' : 'bg-emerald-600 text-white'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB: LIVE SUPPORT INBOX */}
      {activeTab === 'support' && (
        <AdminLiveSupport
          adminFetch={adminFetch}
          onUnauthorized={handleUnauthorized}
          showToast={showToast}
          onTotalUnreadChange={setUnreadChatCount}
        />
      )}

      {/* TAB: CUSTOMER FEEDBACK */}
      {activeTab === 'feedback' && (
        <AdminFeedbackTab
          adminFetch={adminFetch}
          onUnauthorized={handleUnauthorized}
          showToast={showToast}
        />
      )}

      {loadingData && (
        <div className="rounded-lg bg-white p-6 text-center text-sm text-neutral-500 shadow-sm">
          Refreshing store records...
        </div>
      )}

      {/* TAB 1: ORDERS & TRACKING */}
      {activeTab === 'orders' && (
        <section className="rounded-lg bg-white shadow-sm overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-5 py-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#282828]">
                {orderView === 'active'
                  ? `Active Orders (${visibleOrders.length}${dateRange !== 'all' ? ` of ${activeOrders.length}` : ''})`
                  : `Archived Orders (${visibleOrders.length}${dateRange !== 'all' ? ` of ${archivedOrders.length}` : ''})`}
              </h2>
              {orderView === 'archived' && (
                <p className="mt-0.5 text-xs text-neutral-500">
                  Soft-deleted orders are preserved in the database and excluded from sales totals.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Filter active or archived orders"
                className="inline-flex rounded-md border border-neutral-200 bg-neutral-50 p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={orderView === 'active'}
                  onClick={() => setOrderView('active')}
                  className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    orderView === 'active'
                      ? 'bg-white text-[#282828] shadow-sm'
                      : 'text-neutral-600 hover:text-[#282828]'
                  }`}
                >
                  Active ({activeOrders.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={orderView === 'archived'}
                  onClick={() => setOrderView('archived')}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    orderView === 'archived'
                      ? 'bg-white text-[#282828] shadow-sm'
                      : 'text-neutral-600 hover:text-[#282828]'
                  }`}
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>Archived ({archivedOrders.length})</span>
                </button>
              </div>

              {orderView === 'archived' && archivedOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() => openClearModal('archived')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear Archived</span>
                </button>
              )}

              {orders.length > 0 && (
                <button
                  type="button"
                  onClick={() => openClearModal('all')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear All Orders</span>
                </button>
              )}
            </div>
          </div>

          {/* Date-Range Filter & Accountant CSV Export Bar */}
          <div className="flex flex-col gap-3 border-b border-neutral-100 bg-neutral-50/70 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label="Filter orders by date range"
              className="flex flex-wrap items-center gap-1.5"
            >
              {SALES_DATE_RANGE_OPTIONS.map((option) => {
                const isSelected = dateRange === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setDateRange(option.id)}
                    className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#282828] text-white shadow-sm'
                        : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleExportSalesCsv}
              disabled={visibleOrders.length === 0}
              className="inline-flex h-9 w-full sm:w-auto items-center justify-center gap-2 rounded-md border border-[#F68B1E]/40 bg-white px-3.5 text-xs font-semibold text-[#282828] shadow-sm hover:border-[#F68B1E] hover:bg-orange-50/70 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-[#F68B1E]" />
              <span>Download Sales Report (CSV)</span>
            </button>
          </div>

          {visibleOrders.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-neutral-500">
              {dateRange !== 'all'
                ? 'No orders found for the selected date range.'
                : orderView === 'active'
                  ? 'No active customer orders right now.'
                  : 'No archived orders yet.'}
            </div>
          ) : (
            <>
            {/* Mobile & Tablet Card View */}
            <div className="grid grid-cols-1 divide-y divide-neutral-100 md:grid-cols-2 md:divide-y-0 md:gap-4 md:p-4 lg:hidden">
              {visibleOrders.map((ord) => (
                <div
                  key={ord.id}
                  className={`space-y-3 p-4 md:rounded-lg md:border md:border-neutral-200 ${ord.archived ? 'bg-neutral-50/60' : 'bg-white'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-[#282828] tabular-nums">
                        {ord.trackingId}
                      </p>
                      <p className="text-[11px] text-neutral-500">
                        {formatShortDate(ord.createdAt)}
                      </p>
                      {ord.archived && (
                        <p className="mt-0.5 text-[11px] font-medium text-neutral-500">
                          Archived{ord.archivedAt ? ` ${formatShortDate(ord.archivedAt)}` : ''}
                        </p>
                      )}
                    </div>
                    <p className="font-bold text-sm text-[#282828] tabular-nums">
                      {formatNaira(ord.totalNgn)}
                    </p>
                  </div>

                  <div className="space-y-0.5 text-xs">
                    <p className="font-semibold text-[#282828]">{ord.customerName}</p>
                    <p className="text-neutral-600 tabular-nums">{ord.customerPhone}</p>
                    <p className="text-neutral-500">
                      {ord.deliveryAddress || 'Auchi Store Pickup'}
                    </p>
                  </div>

                  <div className="rounded-md bg-neutral-50 px-3 py-2 text-xs text-[#282828]">
                    <p>{ord.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}</p>
                    {ord.giftNote && (
                      <p className="mt-1 text-[11px] text-[#E0760C] font-medium">
                        Gift Note: {ord.giftNote}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[11px] font-medium text-neutral-500">
                      <span>Payment</span>
                      <select
                        aria-label={`Payment status for ${ord.trackingId}`}
                        value={ord.paymentStatus}
                        onChange={(e) =>
                          handleUpdateOrder(ord.id, { paymentStatus: e.target.value })
                        }
                        className="h-9 w-full rounded border border-neutral-300 bg-white px-2 text-xs font-medium text-[#282828] focus:border-[#F68B1E] focus:outline-none"
                      >
                        <option value="Paid">Paid</option>
                        <option value="Pending WhatsApp Confirmation">Pending WhatsApp</option>
                        <option value="Awaiting Transfer">Awaiting Transfer</option>
                        <option value="Awaiting Payment">Awaiting Payment</option>
                      </select>
                    </label>
                    <label className="space-y-1 text-[11px] font-medium text-neutral-500">
                      <span>Order Status</span>
                      <select
                        aria-label={`Tracking status for ${ord.trackingId}`}
                        value={ord.trackingStatus}
                        onChange={(e) =>
                          handleUpdateOrder(ord.id, { trackingStatus: e.target.value })
                        }
                        className="h-9 w-full rounded border border-neutral-300 bg-white px-2 text-xs font-semibold text-[#282828] focus:border-[#F68B1E] focus:outline-none"
                      >
                        {ORDER_STATUS_STEPS.map((step) => (
                          <option key={step} value={step}>
                            {step}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {ord.paymentStatus !== 'Paid' && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateOrder(
                            ord.id,
                            { paymentStatus: 'Paid' },
                            `Payment approved for ${ord.trackingId}. Customer's Official Receipt is now unlocked.`,
                          )
                        }
                        aria-label={`Approve payment for ${ord.trackingId}`}
                        className="inline-flex h-9 flex-1 min-w-[140px] items-center justify-center gap-1.5 rounded-md bg-[#F68B1E] px-3 text-xs font-semibold text-white hover:bg-[#E0760C] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Approve Payment</span>
                      </button>
                    )}
                    <a
                      href={buildCustomerStatusWhatsAppUrl(ord)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Notify ${ord.customerName} on WhatsApp for order ${ord.trackingId}`}
                      className="inline-flex h-9 flex-1 min-w-[140px] items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Notify Customer</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setReceiptOrder(ord)}
                      aria-label={`Print receipt for ${ord.trackingId}`}
                      className="inline-flex h-9 items-center gap-1 rounded-md border border-neutral-300 bg-white px-3 text-xs font-semibold text-[#282828] hover:bg-neutral-100 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Receipt</span>
                    </button>
                    {ord.archived ? (
                      <button
                        type="button"
                        disabled={archivingId === ord.id}
                        onClick={() => void handleRestoreOrder(ord)}
                        aria-label={`Restore order ${ord.trackingId}`}
                        className="inline-flex h-9 items-center gap-1 rounded-md border border-neutral-300 bg-white px-3 text-xs font-semibold text-[#282828] hover:bg-neutral-100 disabled:opacity-50 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{archivingId === ord.id ? 'Restoring...' : 'Restore'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={archivingId === ord.id}
                        onClick={() => setArchiveTarget(ord)}
                        aria-label={`Archive order ${ord.trackingId}`}
                        className="inline-flex h-9 items-center gap-1 rounded-md border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-700 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-50 cursor-pointer"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        <span>Archive</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={deletingOrderId === ord.id}
                      onClick={() => setDeleteTarget(ord)}
                      aria-label={`Permanently delete order ${ord.trackingId}`}
                      className="inline-flex h-9 items-center gap-1 rounded-md border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-neutral-50 text-xs font-semibold text-neutral-600 border-b border-neutral-200">
                  <tr>
                    <th className="px-4 py-3">Order ID</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Items &amp; Gift Note</th>
                    <th className="px-4 py-3">Total (₦)</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Tracking Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {visibleOrders.map((ord) => (
                    <tr
                      key={ord.id}
                      className={`align-top ${
                        ord.archived ? 'bg-neutral-50/40 hover:bg-neutral-50' : 'hover:bg-neutral-50/70'
                      }`}
                    >
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <p className="font-bold text-[#282828] tabular-nums">{ord.trackingId}</p>
                        <p className="text-[11px] text-neutral-500">{formatShortDate(ord.createdAt)}</p>
                        {ord.archived && (
                          <p className="mt-0.5 text-[11px] font-medium text-neutral-500">
                            Archived{ord.archivedAt ? ` ${formatShortDate(ord.archivedAt)}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-[#282828]">{ord.customerName}</p>
                        <p className="text-xs text-neutral-500 tabular-nums">{ord.customerPhone}</p>
                        <p className="text-[11px] text-neutral-500 mt-0.5 max-w-[180px] truncate">
                          {ord.deliveryAddress || 'Auchi Store Pickup'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 max-w-[240px]">
                        <p className="text-xs text-[#282828]">
                          {ord.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}
                        </p>
                        {ord.giftNote && (
                          <p className="mt-1 text-[11px] text-[#E0760C] font-medium">
                            Gift Note: {ord.giftNote}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-bold text-[#282828] tabular-nums whitespace-nowrap">
                        {formatNaira(ord.totalNgn)}
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          aria-label={`Payment status for ${ord.trackingId}`}
                          value={ord.paymentStatus}
                          onChange={(e) =>
                            handleUpdateOrder(ord.id, { paymentStatus: e.target.value })
                          }
                          className="h-8 rounded border border-neutral-300 bg-white px-2 text-xs font-medium focus:border-[#F68B1E] focus:outline-none"
                        >
                          <option value="Paid">Paid</option>
                          <option value="Pending WhatsApp Confirmation">Pending WhatsApp</option>
                          <option value="Awaiting Transfer">Awaiting Transfer</option>
                          <option value="Awaiting Payment">Awaiting Payment</option>
                        </select>
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          aria-label={`Tracking status for ${ord.trackingId}`}
                          value={ord.trackingStatus}
                          onChange={(e) =>
                            handleUpdateOrder(ord.id, { trackingStatus: e.target.value })
                          }
                          className="h-8 rounded border border-neutral-300 bg-white px-2 text-xs font-semibold focus:border-[#F68B1E] focus:outline-none"
                        >
                          {ORDER_STATUS_STEPS.map((step) => (
                            <option key={step} value={step}>
                              {step}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {ord.paymentStatus !== 'Paid' && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateOrder(
                                  ord.id,
                                  { paymentStatus: 'Paid' },
                                  `Payment approved for ${ord.trackingId}. Customer's Official Receipt is now unlocked.`,
                                )
                              }
                              aria-label={`Approve payment for ${ord.trackingId}`}
                              className="inline-flex h-8 items-center gap-1 rounded-md bg-[#F68B1E] px-2.5 text-[11px] font-semibold text-white hover:bg-[#E0760C] transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Approve</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setReceiptOrder(ord)}
                            aria-label={`Print receipt for ${ord.trackingId}`}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 text-[11px] font-semibold text-[#282828] hover:bg-neutral-100 cursor-pointer"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>Receipt</span>
                          </button>
                          <a
                            href={buildCustomerStatusWhatsAppUrl(ord)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Notify ${ord.customerName} on WhatsApp for order ${ord.trackingId}`}
                            className="inline-flex h-8 items-center gap-1 rounded-md bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 transition-colors"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>Notify Customer</span>
                          </a>
                          {ord.archived ? (
                            <button
                              type="button"
                              disabled={archivingId === ord.id}
                              onClick={() => void handleRestoreOrder(ord)}
                              aria-label={`Restore order ${ord.trackingId}`}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 text-[11px] font-semibold text-[#282828] hover:bg-neutral-100 disabled:opacity-50 cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>{archivingId === ord.id ? 'Restoring...' : 'Restore'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={archivingId === ord.id}
                              onClick={() => setArchiveTarget(ord)}
                              aria-label={`Archive order ${ord.trackingId}`}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 text-[11px] font-semibold text-neutral-700 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-50 cursor-pointer"
                            >
                              <Archive className="h-3.5 w-3.5" />
                              <span>Archive</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={deletingOrderId === ord.id}
                            onClick={() => setDeleteTarget(ord)}
                            aria-label={`Permanently delete order ${ord.trackingId}`}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </section>
      )}

      {/* TAB 2: CUSTOM CAKE REQUESTS */}
      {activeTab === 'cakes' && (
        <section className="rounded-lg bg-white shadow-sm overflow-hidden">
          <div className="border-b border-neutral-100 px-5 py-4">
            <h2 className="font-display text-base font-bold text-[#282828]">
              Custom Cake Inquiries ({inquiries.length})
            </h2>
          </div>

          {inquiries.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-neutral-500">
              No custom cake inquiries yet.
            </div>
          ) : (
            <div className="divide-y divide-neutral-100">
              {inquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start lg:justify-between"
                >
                  <div className="space-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#282828] tabular-nums">
                        {inq.referenceCode}
                      </span>
                      <span className="text-neutral-400">·</span>
                      <span className="font-medium text-[#282828]">{inq.customerName}</span>
                      <span className="text-neutral-400">·</span>
                      <span className="text-xs text-neutral-500 tabular-nums">
                        {inq.customerPhone}
                      </span>
                    </div>
                    <p className="text-neutral-700">
                      {inq.size} · {inq.flavor} · {inq.tiers} {inq.tiers === 1 ? 'Tier' : 'Tiers'}
                    </p>
                    <p className="text-xs text-neutral-500">
                      Event: {inq.eventDate} · {inq.fulfillmentType === 'pickup' ? 'Pickup' : 'Delivery'}: {inq.fulfillmentDate}
                    </p>
                    {inq.inscription && (
                      <p className="text-xs text-[#E0760C] font-medium">
                        Inscription: &ldquo;{inq.inscription}&rdquo;
                      </p>
                    )}
                    {inq.notes && (
                      <p className="text-xs text-neutral-600">Notes: {inq.notes}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Status for ${inq.referenceCode}`}
                      value={inq.status}
                      onChange={(e) => handleUpdateInquiry(inq.id, e.target.value)}
                      className="h-9 rounded-md border border-neutral-300 bg-white px-2.5 text-xs font-semibold focus:border-[#F68B1E] focus:outline-none"
                    >
                      <option value="New">New</option>
                      <option value="Quoted">Quoted</option>
                      <option value="Confirmed">Confirmed</option>
                      <option value="Completed">Completed</option>
                    </select>
                    <a
                      href={buildWhatsAppLink(
                        inq.customerPhone,
                        `Hello ${inq.customerName}, thank you for contacting Hosanna Bakery about your custom cake request ${inq.referenceCode} (${inq.size}, ${inq.flavor}). Here is our quote:`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Send Quote</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: PRODUCTS & INVENTORY */}
      {activeTab === 'products' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between rounded-lg bg-white px-5 py-4 shadow-sm">
            <h2 className="font-display text-base font-bold text-[#282828]">
              Catalog &amp; Inventory ({products.length})
            </h2>
            <button
              type="button"
              onClick={openAddProductModal}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#F68B1E] px-4 text-xs font-semibold text-white hover:bg-[#E0760C] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Product</span>
            </button>
          </div>

          <div className="rounded-lg bg-white shadow-sm overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-neutral-50 text-xs font-semibold text-neutral-600 border-b border-neutral-200">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Availability</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {products.map((prod) => (
                  <tr
                    key={prod.id}
                    className={`hover:bg-neutral-50/70 ${
                      showProductForm && form.id === prod.id ? 'bg-orange-50/60' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-11 w-14 shrink-0 overflow-hidden rounded bg-neutral-100">
                          <ProductImage src={prod.imageUrl} alt={prod.name} />
                        </div>
                        <span className="font-medium text-[#282828] line-clamp-1 max-w-[260px]">
                          {prod.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-600 whitespace-nowrap">
                      <div>{prod.category}</div>
                      {(prod.deliveryZone === 'auchi_only' ||
                        prod.deliveryZone === 'edo_state' ||
                        prod.isPerishable) && (
                        <span
                          className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            prod.deliveryZone === 'auchi_only'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-orange-50 text-[#B45309]'
                          }`}
                        >
                          {prod.deliveryZone === 'auchi_only' ? 'Auchi Only' : 'Edo State Only'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-semibold text-[#282828] tabular-nums">
                        {formatNaira(prod.priceNgn)}
                      </span>
                      {prod.comparePriceNgn && prod.comparePriceNgn > prod.priceNgn && (
                        <span className="ml-2 text-xs text-neutral-400 line-through tabular-nums">
                          {formatNaira(prod.comparePriceNgn)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleStock(prod)}
                        className={`text-xs font-semibold px-2.5 py-1 rounded border cursor-pointer ${
                          prod.inStock
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-red-200 bg-red-50 text-red-700'
                        }`}
                      >
                        {prod.inStock ? 'In Stock' : 'Sold Out'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditProductModal(prod)}
                          title={`Edit ${prod.name}`}
                          aria-label={`Edit ${prod.name}`}
                          className="rounded-md p-2 text-neutral-600 hover:bg-orange-50 hover:text-[#F68B1E] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {confirmDeleteId === prod.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(prod)}
                              className="rounded bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded border border-neutral-300 px-2 py-1 text-[11px] font-semibold text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(prod.id)}
                            title={`Delete ${prod.name}`}
                            aria-label={`Delete ${prod.name}`}
                            className="rounded-md p-2 text-neutral-500 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Add / Edit Product Modal (always centered on screen) */}
      {showProductForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close product form backdrop"
            onClick={closeProductModal}
            className="no-print absolute inset-0 bg-black/50 backdrop-blur-[1px] cursor-pointer"
          />
          <form
            onSubmit={handleSaveProduct}
            noValidate
            className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <h3 className="font-display text-base font-bold text-[#282828]">
                {form.id ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={closeProductModal}
                aria-label="Close product form"
                className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-[#282828] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Product Name *
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Category *
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                  {!CATEGORIES.includes(form.category as (typeof CATEGORIES)[number]) && form.category && (
                    <option value={form.category}>{form.category}</option>
                  )}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Selling Price (₦) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={form.priceNgn}
                  onChange={(e) => setForm({ ...form, priceNgn: e.target.value })}
                  placeholder="e.g., 2500"
                  className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm tabular-nums focus:border-[#F68B1E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Regular / Compare Price (₦)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.comparePriceNgn}
                  onChange={(e) => setForm({ ...form, comparePriceNgn: e.target.value })}
                  placeholder="Optional"
                  className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm tabular-nums focus:border-[#F68B1E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Short Label (optional)
                </label>
                <input
                  value={form.badge}
                  onChange={(e) => setForm({ ...form, badge: e.target.value })}
                  placeholder="Fresh Today"
                  className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Description *
              </label>
              <textarea
                required
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full rounded-md border border-neutral-300 p-3 text-sm focus:border-[#F68B1E] focus:outline-none"
              />
            </div>

            <div className="space-y-2.5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 items-end">
                <div className="sm:col-span-2">
                  <div className="h-16 w-20 overflow-hidden rounded-md border border-neutral-200 bg-neutral-100">
                    <ProductImage
                      src={form.imageUrl}
                      alt={form.name || 'Product preview'}
                      fallbackLabel="No photo"
                      eager
                    />
                  </div>
                </div>
                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Product Photo URL or Upload *
                  </label>
                  <input
                    required
                    value={form.imageUrl}
                    onChange={(e) => {
                      setUploadSuccess('');
                      setUploadError('');
                      setForm({ ...form, imageUrl: e.target.value });
                    }}
                    className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label
                    className={`flex h-10 items-center justify-center gap-2 rounded-md border border-dashed border-[#F68B1E] bg-orange-50/50 px-3 text-xs font-semibold text-[#F68B1E] hover:bg-orange-50 ${
                      uploadingImage ? 'opacity-60 cursor-wait' : 'cursor-pointer'
                    }`}
                  >
                    <Upload className="h-4 w-4 shrink-0" />
                    <span>
                      {uploadStage === 'optimizing'
                        ? 'Optimizing image...'
                        : uploadStage === 'uploading'
                          ? 'Uploading...'
                          : 'UPLOAD PHOTO'}
                    </span>
                    <input
                      type="file"
                      disabled={uploadingImage}
                      accept="image/jpeg,image/png,image/webp,image/heic,.heic"
                      onChange={handleImageUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
              {uploadError && (
                <p className="text-xs font-medium text-red-700">{uploadError}</p>
              )}
              {uploadSuccess && (
                <p className="text-xs font-medium text-emerald-700">{uploadSuccess}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-5 text-sm">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.inStock}
                  onChange={(e) => setForm({ ...form, inStock: e.target.checked })}
                  className="accent-[#F68B1E]"
                />
                <span>In Stock</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                  className="accent-[#F68B1E]"
                />
                <span>Featured (Top Selling)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isFlashSale}
                  onChange={(e) => setForm({ ...form, isFlashSale: e.target.checked })}
                  className="accent-[#F68B1E]"
                />
                <span>Today&apos;s Fresh Bakes Shelf</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-lg border border-orange-100 bg-orange-50/40 p-3 sm:grid-cols-2">
              <label className="inline-flex items-start gap-2 text-xs text-[#282828] cursor-pointer sm:pt-5">
                <input
                  type="checkbox"
                  checked={form.isPerishable}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setForm({
                      ...form,
                      isPerishable: checked,
                      deliveryZone: checked
                        ? form.deliveryZone === 'worldwide'
                          ? 'edo_state'
                          : form.deliveryZone
                        : 'worldwide',
                    });
                  }}
                  className="mt-0.5 accent-[#F68B1E]"
                />
                <span>
                  <span className="font-semibold">Perishable bakery item</span>
                  <span className="block text-[11px] text-neutral-500">
                    Restricts shipping to Edo State or Auchi local delivery
                  </span>
                </span>
              </label>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Delivery Zone
                </label>
                <select
                  value={form.deliveryZone}
                  onChange={(e) => {
                    const zone = e.target.value as DeliveryZone;
                    setForm({
                      ...form,
                      deliveryZone: zone,
                      isPerishable: zone === 'auchi_only' || zone === 'edo_state',
                    });
                  }}
                  className="h-9 w-full rounded-md border border-neutral-300 bg-white px-2.5 text-xs font-medium text-[#282828] focus:border-[#F68B1E] focus:outline-none"
                >
                  <option value="worldwide">Worldwide / Nationwide</option>
                  <option value="edo_state">Edo State Only</option>
                  <option value="auchi_only">Auchi Only (Pickup or Local Dispatch)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-3 border-t border-neutral-100 pt-3">
              <button
                type="submit"
                disabled={savingProduct || uploadingImage}
                className="h-10 rounded-md bg-[#F68B1E] px-6 text-xs font-semibold text-white hover:bg-[#E0760C] disabled:opacity-60 cursor-pointer"
              >
                {savingProduct
                  ? 'SAVING...'
                  : uploadingImage
                    ? 'WAIT FOR UPLOAD...'
                    : form.id
                      ? 'SAVE CHANGES'
                      : 'SAVE PRODUCT'}
              </button>
              <button
                type="button"
                onClick={closeProductModal}
                disabled={savingProduct || uploadingImage}
                className="h-10 rounded-md border border-neutral-300 px-5 text-xs font-semibold text-[#282828] hover:bg-neutral-50 disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: SALES OVERVIEW */}
      {activeTab === 'overview' && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-lg bg-white p-6 shadow-sm">
            <p className="text-xs font-medium text-neutral-500">Total Paid Revenue</p>
            <p className="mt-2 font-display text-3xl font-bold text-[#F68B1E] tabular-nums">
              {formatNaira(overview?.totalRevenueNgn ?? 0)}
            </p>
            <p className="mt-1 text-xs text-neutral-500 tabular-nums">
              Across {overview?.paidOrdersCount ?? 0} verified paid orders
            </p>
          </div>

          <div className="rounded-lg bg-white p-6 shadow-sm">
            <p className="text-xs font-medium text-neutral-500">Total Active Orders</p>
            <p className="mt-2 font-display text-3xl font-bold text-[#282828] tabular-nums">
              {overview?.totalOrders ?? 0}
            </p>
            <p className="mt-1 text-xs text-neutral-500 tabular-nums">
              {overview?.pendingDeliveries ?? 0} awaiting delivery completion
              {(overview?.archivedOrdersCount ?? archivedOrders.length) > 0
                ? ` · ${overview?.archivedOrdersCount ?? archivedOrders.length} archived`
                : ''}
            </p>
          </div>

          <div className="rounded-lg bg-white p-6 shadow-sm">
            <p className="text-xs font-medium text-neutral-500">Custom Cake Requests</p>
            <p className="mt-2 font-display text-3xl font-bold text-[#282828] tabular-nums">
              {overview?.cakeInquiriesCount ?? 0}
            </p>
            <p className="mt-1 text-xs text-neutral-500 tabular-nums">
              {overview?.newCakeInquiriesCount ?? 0} new awaiting quote
            </p>
          </div>

          <div className="rounded-lg bg-white p-6 shadow-sm">
            <p className="text-xs font-medium text-neutral-500">Products In Stock</p>
            <p className="mt-2 font-display text-3xl font-bold text-emerald-700 tabular-nums">
              {overview?.inStockProducts ?? 0}
            </p>
            <p className="mt-1 text-xs text-neutral-500 tabular-nums">
              {overview?.outOfStockProducts ?? 0} marked sold out
            </p>
          </div>
        </section>
      )}

      {/* Printable Receipt Modal */}
      {receiptOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close receipt modal"
            onClick={() => setReceiptOrder(null)}
            className="no-print absolute inset-0 bg-black/50 backdrop-blur-[1px] cursor-pointer"
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-4 sm:p-6 shadow-2xl">
            <div className="no-print mb-3 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#282828]">
                Order Receipt — {receiptOrder.trackingId}
              </h3>
              <button
                type="button"
                onClick={() => setReceiptOrder(null)}
                aria-label="Close receipt preview"
                className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-[#282828] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <PrintableReceipt order={receiptOrder} showActions allowUnpaid />
          </div>
        </div>
      )}
      {/* Archive Order Confirmation Modal */}
      {archiveTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="archive-order-modal-title"
        >
          <button
            type="button"
            aria-label="Cancel archiving order"
            disabled={archivingId === archiveTarget.id}
            onClick={() => setArchiveTarget(null)}
            className="absolute inset-0 bg-black/50 backdrop-blur-[1px] cursor-pointer disabled:cursor-default"
          />
          <div className="relative z-10 w-full max-w-md rounded-lg bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-700">
                  <Archive className="h-4.5 w-4.5" />
                </div>
                <h3
                  id="archive-order-modal-title"
                  className="font-display text-base font-bold text-[#282828]"
                >
                  Archive Order {archiveTarget.trackingId}?
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close archive confirmation"
                disabled={archivingId === archiveTarget.id}
                onClick={() => setArchiveTarget(null)}
                className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-[#282828] cursor-pointer disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 text-sm text-neutral-600">
              <p>
                This will hide the order for{' '}
                <span className="font-semibold text-[#282828]">{archiveTarget.customerName}</span> (
                <span className="font-semibold text-[#282828] tabular-nums">
                  {formatNaira(archiveTarget.totalNgn)}
                </span>
                ) from Active Orders and exclude it from sales totals.
              </p>
              <p className="text-xs text-neutral-500">
                The order will not be permanently deleted from the database. You can view or restore
                it anytime from the Archived tab.
              </p>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={archivingId === archiveTarget.id}
                onClick={() => setArchiveTarget(null)}
                className="h-9 rounded-md border border-neutral-300 bg-white px-4 text-xs font-semibold text-[#282828] hover:bg-neutral-50 disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={archivingId === archiveTarget.id}
                onClick={() => void handleConfirmArchive()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-amber-600 px-4 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>{archivingId === archiveTarget.id ? 'Archiving...' : 'Archive Order'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Permanent Single Order Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-order-modal-title"
        >
          <button
            type="button"
            aria-label="Cancel deleting order"
            disabled={deletingOrderId === deleteTarget.id}
            onClick={() => setDeleteTarget(null)}
            className="absolute inset-0 bg-black/50 backdrop-blur-[1px] cursor-pointer disabled:cursor-default"
          />
          <div className="relative z-10 w-full max-w-md rounded-lg bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-red-50 text-red-700">
                  <Trash2 className="h-4.5 w-4.5" />
                </div>
                <h3
                  id="delete-order-modal-title"
                  className="font-display text-base font-bold text-[#282828]"
                >
                  Permanently Delete {deleteTarget.trackingId}?
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close delete confirmation"
                disabled={deletingOrderId === deleteTarget.id}
                onClick={() => setDeleteTarget(null)}
                className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-[#282828] cursor-pointer disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 text-sm text-neutral-600">
              <p>
                This will permanently remove the order for{' '}
                <span className="font-semibold text-[#282828]">{deleteTarget.customerName}</span> (
                <span className="font-semibold text-[#282828] tabular-nums">
                  {formatNaira(deleteTarget.totalNgn)}
                </span>
                ) from your database.
              </p>
              <p className="text-xs font-medium text-red-700">
                This action cannot be undone.
              </p>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deletingOrderId === deleteTarget.id}
                onClick={() => setDeleteTarget(null)}
                className="h-9 rounded-md border border-neutral-300 bg-white px-4 text-xs font-semibold text-[#282828] hover:bg-neutral-50 disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingOrderId === deleteTarget.id}
                onClick={() => void handleConfirmDeleteOrder()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>
                  {deletingOrderId === deleteTarget.id ? 'Deleting...' : 'Delete Permanently'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Clear Orders Confirmation Modal */}
      {clearScope && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-orders-modal-title"
        >
          <button
            type="button"
            aria-label="Cancel clearing orders"
            disabled={clearingOrders}
            onClick={() => {
              setClearScope(null);
              setClearConfirmed(false);
            }}
            className="absolute inset-0 bg-black/50 backdrop-blur-[1px] cursor-pointer disabled:cursor-default"
          />
          <div className="relative z-10 w-full max-w-md rounded-lg bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-red-50 text-red-700">
                  <Trash2 className="h-4.5 w-4.5" />
                </div>
                <h3
                  id="clear-orders-modal-title"
                  className="font-display text-base font-bold text-[#282828]"
                >
                  {clearScope === 'all'
                    ? `Clear All Orders (${orders.length})?`
                    : `Clear Archived Orders (${archivedOrders.length})?`}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close clear confirmation"
                disabled={clearingOrders}
                onClick={() => {
                  setClearScope(null);
                  setClearConfirmed(false);
                }}
                className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-[#282828] cursor-pointer disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-neutral-600">
              <p>
                {clearScope === 'all'
                  ? `This will permanently delete all ${orders.length} order${orders.length === 1 ? '' : 's'} — both active (${activeOrders.length}) and archived (${archivedOrders.length}) — and reset order sales totals to ₦0.`
                  : `This will permanently delete all ${archivedOrders.length} archived order${archivedOrders.length === 1 ? '' : 's'} from your database. Active orders (${activeOrders.length}) will not be affected.`}
              </p>

              <label className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50/70 p-3 text-xs font-medium text-red-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearConfirmed}
                  onChange={(e) => setClearConfirmed(e.target.checked)}
                  disabled={clearingOrders}
                  className="mt-0.5 h-4 w-4 rounded border-red-300 text-red-600 focus:ring-red-500"
                />
                <span>
                  I understand this permanently deletes{' '}
                  {clearScope === 'all' ? 'all active and archived orders' : 'all archived orders'}{' '}
                  and cannot be undone.
                </span>
              </label>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={clearingOrders}
                onClick={() => {
                  setClearScope(null);
                  setClearConfirmed(false);
                }}
                className="h-9 rounded-md border border-neutral-300 bg-white px-4 text-xs font-semibold text-[#282828] hover:bg-neutral-50 disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingOrders || !clearConfirmed}
                onClick={() => void handleConfirmClearOrders()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>
                  {clearingOrders
                    ? 'Clearing...'
                    : clearScope === 'all'
                      ? 'Clear All Orders'
                      : 'Clear Archived'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
