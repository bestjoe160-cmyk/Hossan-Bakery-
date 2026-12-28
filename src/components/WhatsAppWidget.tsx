import { useEffect, useRef, useState, useCallback, type ChangeEvent, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  MessageCircle,
  Send,
  X,
  RotateCcw,
  Clock,
  Sparkles,
  Headphones,
  ImagePlus,
  Loader2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { buildWhatsAppLink, sanitizeImageUrl } from '../lib/format';
import { STORE_NAME } from '../lib/constants';
import { supabase } from '../lib/supabase';
import { playChatChime } from '../lib/sound';
import { compressImage, fileToDataUrl } from '../utils/compressImage';
import { CHAT_LINK_BLOCKED_MESSAGE, containsSuspiciousLink } from '../lib/chatSafety';
import type { ChatMessageRecord, ChatSenderType, ChatSessionRecord } from '../lib/types';

const SESSION_STORAGE_KEY = 'hosanna_live_chat_session_id';
const SESSION_TOKEN_STORAGE_KEY = 'hosanna_live_chat_session_token';
const NO_REPLY_FALLBACK_MS = 2 * 60 * 1000; // 2 minutes
const POLL_INTERVAL_MS = 4500; // Fallback sync for strict RLS when anon Realtime is blocked

const QUICK_REPLIES = [
  'Hello! I want to order fresh bread or pastries.',
  'I would like a quote for a custom cake.',
  'Can you share delivery fees and timing?',
  'I need help tracking an existing order.',
];

interface RawRealtimeChatMessage {
  id: string;
  session_id: string;
  sender_role: string;
  sender_type?: string | null;
  message_text: string;
  attachment_path?: string | null;
  created_at: string | null;
}

function resolveSenderType(row: { sender_role: string; sender_type?: string | null }): ChatSenderType {
  if (row.sender_type === 'ai' || row.sender_type === 'admin' || row.sender_type === 'customer') {
    return row.sender_type;
  }
  if (row.sender_role === 'ai') return 'ai';
  return row.sender_role === 'admin' ? 'admin' : 'customer';
}

const DELIVERY_ZONES_FAQ_REPLY =
  'Fresh perishable bakery items (cakes, bread, pastries & small chops) are delivered strictly within Edo State—via Auchi pickup, Auchi same-day dispatch, or Edo State addresses—to guarantee freshness. Gift hampers and non-perishable collections ship nationwide across Nigeria and internationally!';

const TRACK_ORDER_FAQ_REPLY =
  'You can track your order live on our Track Order page using your HSN tracking ID (sent on your receipt). Visit /track anytime to check live status updates!';

function mergeMessageIdempotent(
  prev: ChatMessageRecord[],
  incoming: ChatMessageRecord,
): ChatMessageRecord[] {
  const existingIdx = prev.findIndex((m) => m.id === incoming.id);
  if (existingIdx !== -1) {
    const existing = prev[existingIdx]!;
    if (!existing.attachmentUrl && incoming.attachmentUrl) {
      const copy = [...prev];
      copy[existingIdx] = {
        ...existing,
        attachmentPath: incoming.attachmentPath ?? existing.attachmentPath,
        attachmentUrl: incoming.attachmentUrl,
      };
      return copy;
    }
    return prev;
  }
  return [...prev, incoming].sort((a, b) => {
    const aMs = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bMs = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return aMs - bMs;
  });
}

function formatMessageTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-NG', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function WhatsAppWidget() {
  const { pathname } = useLocation();
  const { config } = useStore();

  const [open, setOpen] = useState(false);
  const [session, setSession] = useState<ChatSessionRecord | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loadingSession, setLoadingSession] = useState(false);

  // Onboarding form state
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [firstMessage, setFirstMessage] = useState('');
  const [starting, setStarting] = useState(false);

  // Active chat composer state
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadStage, setUploadStage] = useState<'idle' | 'optimizing' | 'uploading'>('idle');
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [aiTyping, setAiTyping] = useState(false);
  const [requestingAdmin, setRequestingAdmin] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Unread admin replies while minimized + 2-minute WhatsApp fallback prompt
  const [unreadReplies, setUnreadReplies] = useState(0);
  const [showWhatsAppFallback, setShowWhatsAppFallback] = useState(false);

  const openRef = useRef(open);
  const activeSessionIdRef = useRef<string | null>(null);
  const sessionTokenRef = useRef<string>('');
  const knownMessageIdsRef = useRef<Set<string>>(new Set());
  const isFetchingHistoryRef = useRef(false);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    openRef.current = open;
    if (open) {
      setUnreadReplies(0);
    }
  }, [open]);

  useEffect(() => {
    activeSessionIdRef.current = session?.id ?? null;
  }, [session?.id]);

  useEffect(() => {
    if (!open && !previewImageUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewImageUrl) {
          setPreviewImageUrl(null);
        } else {
          setOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, previewImageUrl]);

  const scrollToBottom = useCallback(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);

  useEffect(() => {
    if (open && session) {
      scrollToBottom();
    }
  }, [open, session, messages, aiTyping, showWhatsAppFallback, scrollToBottom]);

  // Restore saved session and silently poll for new admin replies
  const fetchSessionHistory = useCallback(
    async (sessionId: string, options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (silent && isFetchingHistoryRef.current) return;

      isFetchingHistoryRef.current = true;
      if (!silent) {
        setLoadingSession(true);
        setErrorMsg('');
      }

      try {
        const res = await fetch(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, {
          cache: 'no-store',
          headers: sessionTokenRef.current
            ? { 'x-chat-token': sessionTokenRef.current }
            : undefined,
        });

        // Ignore stale responses if the user started or reset to a different session
        if (activeSessionIdRef.current && activeSessionIdRef.current !== sessionId) {
          return;
        }
        if (silent && activeSessionIdRef.current !== sessionId) {
          return;
        }

        if (res.status === 404 || res.status === 401) {
          try {
            window.localStorage.removeItem(SESSION_STORAGE_KEY);
            window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
          } catch {
            // ignore storage errors
          }
          activeSessionIdRef.current = null;
          sessionTokenRef.current = '';
          knownMessageIdsRef.current.clear();
          setSession(null);
          setMessages([]);
          return;
        }
        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
          if (!silent && res.status === 409) {
            setErrorMsg(errBody?.error || 'Live chat is being set up.');
          }
          return;
        }

        const data = (await res.json()) as {
          session: ChatSessionRecord;
          messages: ChatMessageRecord[];
        };

        if (activeSessionIdRef.current && activeSessionIdRef.current !== sessionId) {
          return;
        }
        if (silent && activeSessionIdRef.current !== sessionId) {
          return;
        }

        const incomingMessages = data.messages || [];
        let newAdminReplyCount = 0;
        for (const msg of incomingMessages) {
          if (!knownMessageIdsRef.current.has(msg.id)) {
            knownMessageIdsRef.current.add(msg.id);
            if (silent && msg.senderRole === 'admin') {
              newAdminReplyCount += 1;
            }
          }
        }

        if (newAdminReplyCount > 0) {
          playChatChime('customer');
          setShowWhatsAppFallback(false);
          if (!openRef.current) {
            setUnreadReplies((c) => c + newAdminReplyCount);
          }
        }

        activeSessionIdRef.current = data.session.id;
        setSession((prev) => {
          if (
            prev &&
            prev.id === data.session.id &&
            prev.status === data.session.status &&
            Boolean(prev.isHumanTakeover) === Boolean(data.session.isHumanTakeover) &&
            prev.lastMessage === data.session.lastMessage &&
            prev.updatedAt === data.session.updatedAt &&
            prev.unreadAdmin === data.session.unreadAdmin
          ) {
            return prev;
          }
          return data.session;
        });

        setMessages((prev) => {
          const localFaqs = prev.filter((m) => m.id.startsWith('local-faq-'));
          const combinedIncoming = [...incomingMessages, ...localFaqs];
          if (
            prev.length === combinedIncoming.length &&
            prev.every(
              (m, idx) =>
                m.id === combinedIncoming[idx]?.id &&
                m.senderType === combinedIncoming[idx]?.senderType &&
                Boolean(m.attachmentUrl) === Boolean(combinedIncoming[idx]?.attachmentUrl),
            )
          ) {
            return prev;
          }
          let merged = prev;
          for (const msg of incomingMessages) {
            merged = mergeMessageIdempotent(merged, msg);
          }
          return merged;
        });
      } catch {
        // Keep quiet on transient offline loads
      } finally {
        isFetchingHistoryRef.current = false;
        if (!silent) {
          setLoadingSession(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (pathname.startsWith('/admin')) return;
    let savedId = '';
    let savedToken = '';
    try {
      savedId = window.localStorage.getItem(SESSION_STORAGE_KEY) || '';
      savedToken = window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY) || '';
    } catch {
      savedId = '';
      savedToken = '';
    }
    if (savedId && savedToken) {
      activeSessionIdRef.current = savedId;
      sessionTokenRef.current = savedToken;
      void fetchSessionHistory(savedId);
    } else if (savedId && !savedToken) {
      // Clear legacy pre-token session so the customer starts fresh with a signed session
      try {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
    }
  }, [pathname, fetchSessionHistory]);

  // Keep customer chat live via silent polling fallback (works under strict RLS)
  // plus Supabase Realtime when permitted.
  useEffect(() => {
    const sessionId = session?.id;
    if (!sessionId || pathname.startsWith('/admin')) return;

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchSessionHistory(sessionId, { silent: true });
      }
    }, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchSessionHistory(sessionId, { silent: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const channel = supabase
      ? supabase
          .channel(`hosanna-chat-${sessionId}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'chat_messages',
              filter: `session_id=eq.${sessionId}`,
            },
            (payload) => {
              const row = payload.new as RawRealtimeChatMessage;
              if (!row?.id || row.session_id !== sessionId) return;
              if (knownMessageIdsRef.current.has(row.id)) return;
              knownMessageIdsRef.current.add(row.id);

              const senderType = resolveSenderType(row);
              const incoming: ChatMessageRecord = {
                id: row.id,
                sessionId: row.session_id,
                senderRole: senderType === 'customer' ? 'customer' : 'admin',
                senderType,
                messageText: row.message_text || '',
                attachmentPath: row.attachment_path || null,
                attachmentUrl: null,
                createdAt: row.created_at || new Date().toISOString(),
              };

              if (incoming.senderRole === 'admin') {
                playChatChime('customer');
                setShowWhatsAppFallback(false);
                if (!openRef.current) {
                  setUnreadReplies((c) => c + 1);
                }
              }

              setMessages((prev) => mergeMessageIdempotent(prev, incoming));
              if (row.attachment_path) {
                void fetchSessionHistory(sessionId, { silent: true });
              }
            },
          )
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'chat_sessions',
              filter: `id=eq.${sessionId}`,
            },
            (payload) => {
              const updated = payload.new as { status?: string; updated_at?: string };
              if (updated?.status) {
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        status: updated.status === 'resolved' ? 'resolved' : 'open',
                        updatedAt: updated.updated_at || prev.updatedAt,
                      }
                    : prev,
                );
              }
            },
          )
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              void fetchSessionHistory(sessionId, { silent: true });
            }
          })
      : null;

    return () => {
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (channel) {
        void supabase?.removeChannel(channel);
      }
    };
  }, [session?.id, pathname, fetchSessionHistory]);

  // Trigger friendly WhatsApp fallback if no admin replies within 2 minutes
  useEffect(() => {
    if (!session || messages.length === 0) {
      setShowWhatsAppFallback(false);
      return;
    }

    const lastMessage = messages[messages.length - 1];
    if (!lastMessage || lastMessage.senderRole !== 'customer') {
      setShowWhatsAppFallback(false);
      return;
    }

    const sentMs = lastMessage.createdAt ? new Date(lastMessage.createdAt).getTime() : Date.now();
    const elapsed = Math.max(0, Date.now() - sentMs);
    const remaining = NO_REPLY_FALLBACK_MS - elapsed;

    if (remaining <= 0) {
      setShowWhatsAppFallback(true);
      return;
    }

    setShowWhatsAppFallback(false);
    const timer = window.setTimeout(() => {
      setShowWhatsAppFallback(true);
    }, remaining);

    return () => window.clearTimeout(timer);
  }, [session, messages]);

  // Keep the Staff Admin dashboard uncluttered.
  if (pathname.startsWith('/admin')) {
    return null;
  }

  const handleStartChat = async (e: FormEvent, presetText?: string) => {
    e.preventDefault();
    const nameClean = customerName.trim();
    if (!nameClean) {
      setErrorMsg('Please enter your name to start chatting.');
      return;
    }
    const textClean = (presetText ?? firstMessage).trim();
    if (containsSuspiciousLink(nameClean) || containsSuspiciousLink(textClean)) {
      setErrorMsg(CHAT_LINK_BLOCKED_MESSAGE);
      return;
    }

    setStarting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/chat/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: nameClean,
          customerPhone: customerPhone.trim(),
          initialMessage: textClean,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        session?: ChatSessionRecord;
        messages?: ChatMessageRecord[];
        sessionToken?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.session || !data.sessionToken) {
        setErrorMsg(data?.error || 'Could not start live chat right now.');
        return;
      }

      try {
        window.localStorage.setItem(SESSION_STORAGE_KEY, data.session.id);
        window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, data.sessionToken);
      } catch {
        // ignore storage errors
      }
      activeSessionIdRef.current = data.session.id;
      sessionTokenRef.current = data.sessionToken;
      knownMessageIdsRef.current = new Set((data.messages || []).map((m) => m.id));
      setSession(data.session);
      setMessages(data.messages || []);
      setFirstMessage('');
      setShowWhatsAppFallback(false);

      if (textClean && !data.session.isHumanTakeover) {
        void triggerAiAutoReply(data.session.id, textClean);
      }
    } catch {
      setErrorMsg('Unable to connect right now. Please try WhatsApp below.');
    } finally {
      setStarting(false);
    }
  };

  const triggerAiAutoReply = async (sessionId: string, messageText: string) => {
    setAiTyping(true);
    try {
      const res = await fetch('/api/chat/auto-reply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(sessionTokenRef.current ? { 'x-chat-token': sessionTokenRef.current } : {}),
        },
        body: JSON.stringify({ sessionId, messageText }),
      });
      const data = (await res.json().catch(() => null)) as {
        skipped?: boolean;
        message?: ChatMessageRecord;
        session?: ChatSessionRecord;
      } | null;

      if (!res.ok || !data) {
        return;
      }
      if (data.session) {
        setSession(data.session);
      }
      if (!data.skipped && data.message) {
        if (!knownMessageIdsRef.current.has(data.message.id)) {
          knownMessageIdsRef.current.add(data.message.id);
          playChatChime('customer');
          if (!openRef.current) {
            setUnreadReplies((c) => c + 1);
          }
        }
        setShowWhatsAppFallback(false);
        setMessages((prev) => mergeMessageIdempotent(prev, data.message!));
      }
    } catch {
      // Customer message is already saved; human support can still reply.
    } finally {
      setAiTyping(false);
    }
  };

  const appendLocalFaqExchange = (question: string, answer: string) => {
    if (!session) return;
    const now = Date.now();
    const userMsg: ChatMessageRecord = {
      id: `local-faq-q-${now}`,
      sessionId: session.id,
      senderRole: 'customer',
      senderType: 'customer',
      messageText: question,
      createdAt: new Date(now).toISOString(),
    };
    const botMsg: ChatMessageRecord = {
      id: `local-faq-a-${now + 1}`,
      sessionId: session.id,
      senderRole: 'admin',
      senderType: 'ai',
      messageText: answer,
      createdAt: new Date(now + 1).toISOString(),
    };
    knownMessageIdsRef.current.add(userMsg.id);
    knownMessageIdsRef.current.add(botMsg.id);
    setShowWhatsAppFallback(false);
    setMessages((prev) => mergeMessageIdempotent(mergeMessageIdempotent(prev, userMsg), botMsg));
  };

  const handleRequestAdminHandoff = async () => {
    if (!session || requestingAdmin) return;
    setRequestingAdmin(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/chat/sessions/${encodeURIComponent(session.id)}/handoff`, {
        method: 'POST',
        headers: sessionTokenRef.current
          ? { 'x-chat-token': sessionTokenRef.current }
          : undefined,
      });
      const data = (await res.json().catch(() => null)) as {
        message?: ChatMessageRecord;
        session?: ChatSessionRecord;
        error?: string;
      } | null;
      if (res.status === 401) {
        handleResetChat();
        setErrorMsg('Chat session expired. Please start a new chat.');
        return;
      }
      if (!res.ok || !data?.message) {
        setErrorMsg(data?.error || 'Could not alert support right now.');
        return;
      }
      knownMessageIdsRef.current.add(data.message.id);
      setMessages((prev) => mergeMessageIdempotent(prev, data.message!));
      if (data.session) {
        setSession(data.session);
      } else {
        setSession((prev) => (prev ? { ...prev, isHumanTakeover: true } : prev));
      }
      setShowWhatsAppFallback(false);
    } catch {
      setErrorMsg('Network issue — please try WhatsApp below.');
    } finally {
      setRequestingAdmin(false);
    }
  };

  const handleSendMessage = async (e: FormEvent, customText?: string) => {
    e.preventDefault();
    if (!session) return;
    const textClean = (customText ?? draft).trim();
    if (!textClean || sending) return;
    if (containsSuspiciousLink(textClean)) {
      setErrorMsg(CHAT_LINK_BLOCKED_MESSAGE);
      return;
    }

    setSending(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/chat/sessions/${encodeURIComponent(session.id)}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(sessionTokenRef.current ? { 'x-chat-token': sessionTokenRef.current } : {}),
        },
        body: JSON.stringify({ messageText: textClean }),
      });
      const data = (await res.json().catch(() => null)) as {
        message?: ChatMessageRecord;
        session?: ChatSessionRecord;
        error?: string;
      } | null;

      if (res.status === 401) {
        handleResetChat();
        setErrorMsg('Chat session expired. Please start a new chat.');
        return;
      }
      if (!res.ok || !data?.message) {
        setErrorMsg(data?.error || 'Message could not be sent.');
        return;
      }

      setDraft('');
      setShowWhatsAppFallback(false);
      knownMessageIdsRef.current.add(data.message.id);
      setMessages((prev) => mergeMessageIdempotent(prev, data.message!));
      const updatedSession = data.session ?? session;
      if (data.session) setSession(data.session);

      if (!updatedSession.isHumanTakeover) {
        void triggerAiAutoReply(session.id, textClean);
      }
    } catch {
      setErrorMsg('Network issue — please try sending again or continue on WhatsApp.');
    } finally {
      setSending(false);
    }
  };

  const handleAttachmentSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !session || uploadStage !== 'idle') return;
    if (containsSuspiciousLink(draft.trim())) {
      setErrorMsg(CHAT_LINK_BLOCKED_MESSAGE);
      return;
    }

    setErrorMsg('');
    setUploadStage('optimizing');
    try {
      const compressed = await compressImage(file);
      const dataUrl = await fileToDataUrl(compressed.file);
      setUploadStage('uploading');

      const res = await fetch(
        `/api/chat/sessions/${encodeURIComponent(session.id)}/upload`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(sessionTokenRef.current ? { 'x-chat-token': sessionTokenRef.current } : {}),
          },
          body: JSON.stringify({
            fileName: compressed.file.name,
            mimeType: compressed.mimeType,
            dataBase64: dataUrl,
            caption: draft.trim(),
          }),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        message?: ChatMessageRecord;
        session?: ChatSessionRecord;
        error?: string;
      } | null;

      if (res.status === 401) {
        handleResetChat();
        setErrorMsg('Chat session expired. Please start a new chat.');
        return;
      }
      if (!res.ok || !data?.message) {
        setErrorMsg(data?.error || 'Could not upload photo right now.');
        return;
      }

      setDraft('');
      setShowWhatsAppFallback(false);
      knownMessageIdsRef.current.add(data.message.id);
      setMessages((prev) => mergeMessageIdempotent(prev, data.message!));
      if (data.session) {
        setSession(data.session);
      } else {
        setSession((prev) => (prev ? { ...prev, isHumanTakeover: true } : prev));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to process or upload this image.',
      );
    } finally {
      setUploadStage('idle');
    }
  };

  const handleResetChat = () => {
    try {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    activeSessionIdRef.current = null;
    sessionTokenRef.current = '';
    knownMessageIdsRef.current.clear();
    setSession(null);
    setMessages([]);
    setDraft('');
    setFirstMessage('');
    setErrorMsg('');
    setAiTyping(false);
    setShowWhatsAppFallback(false);
    setUnreadReplies(0);
  };

  const lastCustomerText =
    [...messages].reverse().find((m) => m.senderRole === 'customer')?.messageText || '';

  const fallbackWhatsAppHref = buildWhatsAppLink(
    config.whatsappNumber,
    session
      ? `Hello ${STORE_NAME}! My name is ${session.customerName}${session.customerPhone ? ` (${session.customerPhone})` : ''}. I started a live chat on your website${lastCustomerText ? `: "${lastCustomerText}"` : '.'}`
      : `Hello ${STORE_NAME}, I would like to chat about an order.`,
  );

  return (
    <div className="no-print fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 flex flex-col items-end gap-3">
      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Hosanna Live Support Chat"
          className="flex w-[calc(100vw-2rem)] sm:w-[360px] max-h-[min(560px,calc(100dvh-6rem))] sm:max-h-[min(580px,calc(100dvh-7rem))] flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl"
        >
          {/* Chat Header */}
          <div className="flex items-center justify-between gap-2 bg-[#F68B1E] px-4 py-3 text-white shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-white shrink-0" />
                <p className="font-display text-sm font-bold leading-tight truncate">
                  Hosanna Live Support
                </p>
              </div>
              <p className="text-[11px] text-orange-50 truncate">
                {session
                  ? session.status === 'resolved'
                    ? 'Conversation marked resolved · reply to reopen'
                    : session.isHumanTakeover
                      ? `Support Team joined · ${session.customerName}`
                      : `Hosanna Assistant active · ${session.customerName}`
                  : 'Instant answers & live Auchi support'}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {session && (
                <button
                  type="button"
                  onClick={handleResetChat}
                  title="Start a new chat"
                  aria-label="Start a new chat"
                  className="rounded-full p-1.5 text-white/95 hover:bg-white/20 transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close live chat"
                className="rounded-full p-1.5 text-white/95 hover:bg-white/20 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          {!session ? (
            <form
              onSubmit={(e) => void handleStartChat(e)}
              className="flex flex-1 flex-col justify-between overflow-y-auto bg-[#ECE5DD]/45 p-4 space-y-3"
            >
              <div className="space-y-3">
                <div className="rounded-xl rounded-tl-sm bg-white p-3 text-xs leading-relaxed text-[#282828] shadow-sm">
                  Welcome to <strong>{STORE_NAME}</strong>! Enter your name below to chat directly
                  with our team in real time.
                </div>

                {errorMsg && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-800">
                    {errorMsg}
                  </div>
                )}

                <div className="space-y-2.5 rounded-xl bg-white p-3.5 shadow-sm">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-neutral-700">
                      Your Name <span className="text-red-500">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Chidinma Okafor"
                      className="h-10 sm:h-9 w-full rounded-lg border border-neutral-300 px-3 text-sm sm:text-xs text-[#282828] placeholder:text-neutral-400 focus:border-[#F68B1E] focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/25"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-neutral-700">
                      Phone Number <span className="font-normal text-neutral-400">(optional)</span>
                    </span>
                    <input
                      type="tel"
                      maxLength={32}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="e.g. 0803 123 4567"
                      className="h-10 sm:h-9 w-full rounded-lg border border-neutral-300 px-3 text-sm sm:text-xs text-[#282828] placeholder:text-neutral-400 focus:border-[#F68B1E] focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/25"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-neutral-700">
                      Message <span className="font-normal text-neutral-400">(optional)</span>
                    </span>
                    <textarea
                      rows={2}
                      maxLength={2000}
                      value={firstMessage}
                      onChange={(e) => setFirstMessage(e.target.value)}
                      placeholder="How can we help today?"
                      className="w-full resize-none rounded-lg border border-neutral-300 px-3 py-2 text-sm sm:text-xs text-[#282828] placeholder:text-neutral-400 focus:border-[#F68B1E] focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/25"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={starting || loadingSession}
                    className="inline-flex h-10 sm:h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#F68B1E] text-xs font-semibold text-white hover:bg-[#E0760C] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>{starting ? 'Starting Chat...' : 'Start Live Chat'}</span>
                  </button>
                </div>

                {customerName.trim().length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-neutral-600">Quick start</p>
                    <div className="flex flex-col items-start gap-1.5">
                      {QUICK_REPLIES.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          disabled={starting}
                          onClick={(e) => void handleStartChat(e, preset)}
                          className="rounded-lg border border-orange-200 bg-white px-3 py-1.5 text-left text-[11px] font-medium text-[#282828] hover:bg-orange-50 hover:border-[#F68B1E] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 text-center">
                <a
                  href={fallbackWhatsAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#E0760C] hover:underline"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Prefer WhatsApp? Chat there instead</span>
                </a>
              </div>
            </form>
          ) : (
            <>
              {/* Live Messages Stream */}
              <div className="flex-1 overflow-y-auto bg-[#ECE5DD]/50 p-3.5 space-y-2.5 min-h-[240px]">
                <div className="rounded-xl rounded-tl-sm bg-white px-3 py-2 text-xs leading-relaxed text-[#282828] shadow-sm">
                  Hi <strong>{session.customerName}</strong>! Our Auchi bakery team receives your
                  messages instantly right here.
                </div>

                {messages.length === 0 && !loadingSession && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-medium text-neutral-600">Quick messages</p>
                    <div className="flex flex-col items-start gap-1.5">
                      {QUICK_REPLIES.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          disabled={sending}
                          onClick={(e) => void handleSendMessage(e, preset)}
                          className="rounded-lg border border-orange-200 bg-white px-3 py-1.5 text-left text-[11px] font-medium text-[#282828] hover:bg-orange-50 hover:border-[#F68B1E] transition-colors cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((msg) => {
                  const isCustomer = msg.senderRole === 'customer';
                  const isAi =
                    !isCustomer && (msg.senderType === 'ai' || (!msg.senderType && false));
                  const isTrackFaq = msg.id.startsWith('local-faq-a-') && msg.messageText.includes('/track');
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isCustomer ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-xl px-3 py-2 text-xs leading-relaxed shadow-sm ${
                          isCustomer
                            ? 'rounded-tr-sm bg-[#FFF0E0] text-[#282828] border border-orange-200/70'
                            : 'rounded-tl-sm bg-white text-[#282828]'
                        }`}
                      >
                        {!isCustomer && (
                          <p
                            className={`mb-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              isAi
                                ? 'bg-orange-50 text-[#E0760C]'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {isAi ? (
                              <>
                                <Sparkles className="h-2.5 w-2.5" />
                                <span>Hosanna Assistant</span>
                              </>
                            ) : (
                              <>
                                <Headphones className="h-2.5 w-2.5" />
                                <span>Support Team</span>
                              </>
                            )}
                          </p>
                        )}
                        {(() => {
                          const safeImgUrl = sanitizeImageUrl(msg.attachmentUrl);
                          if (safeImgUrl) {
                            return (
                              <button
                                type="button"
                                onClick={() => setPreviewImageUrl(safeImgUrl)}
                                className="mb-1.5 block overflow-hidden rounded-lg border border-black/10 bg-neutral-100 cursor-zoom-in"
                                aria-label="View uploaded photo full size"
                              >
                                <img
                                  src={safeImgUrl}
                                  alt="Uploaded chat attachment"
                                  loading="lazy"
                                  decoding="async"
                                  className="max-h-48 w-full object-cover"
                                />
                              </button>
                            );
                          }
                          if (msg.attachmentPath) {
                            return (
                              <div className="mb-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-[11px] text-neutral-500">
                                Loading photo preview...
                              </div>
                            );
                          }
                          return null;
                        })()}
                        <p className="whitespace-pre-wrap break-words">{msg.messageText}</p>
                        {isTrackFaq && (
                          <Link
                            to="/track"
                            onClick={() => setOpen(false)}
                            className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-[#F68B1E] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#E0760C]"
                          >
                            Open Track Order Page
                          </Link>
                        )}
                        <p className="mt-1 text-right text-[10px] text-neutral-500">
                          {formatMessageTime(msg.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })}

                {aiTyping && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-1.5 rounded-xl rounded-tl-sm bg-white px-3 py-2 text-[11px] font-medium text-neutral-600 shadow-sm">
                      <Sparkles className="h-3 w-3 text-[#F68B1E] animate-pulse" />
                      <span>Hosanna Assistant is typing...</span>
                    </div>
                  </div>
                )}

                {showWhatsAppFallback && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 shadow-sm space-y-2">
                    <div className="flex items-start gap-2">
                      <Clock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                      <p className="leading-relaxed">
                        Our team may be baking or assisting walk-in customers right now. For a
                        faster response, feel free to continue this chat on WhatsApp!
                      </p>
                    </div>
                    <a
                      href={fallbackWhatsAppHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 sm:h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#F68B1E] px-3 text-[11px] font-semibold text-white hover:bg-[#E0760C] transition-colors"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Continue on WhatsApp</span>
                    </a>
                  </div>
                )}

                {errorMsg && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-800">
                    {errorMsg}
                  </div>
                )}

                <div ref={endOfMessagesRef} />
              </div>

              {/* Zero-Cost Quick-Tap FAQ Buttons */}
              <div className="flex items-center gap-1.5 overflow-x-auto border-t border-neutral-100 bg-neutral-50 px-2.5 py-2 shrink-0">
                <button
                  type="button"
                  onClick={() => appendLocalFaqExchange('Delivery Zones', DELIVERY_ZONES_FAQ_REPLY)}
                  className="shrink-0 rounded-md border border-orange-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#282828] hover:border-[#F68B1E] hover:bg-orange-50 transition-colors cursor-pointer"
                >
                  Delivery Zones
                </button>
                <button
                  type="button"
                  onClick={() => appendLocalFaqExchange('Track My Order', TRACK_ORDER_FAQ_REPLY)}
                  className="shrink-0 rounded-md border border-orange-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#282828] hover:border-[#F68B1E] hover:bg-orange-50 transition-colors cursor-pointer"
                >
                  Track My Order
                </button>
                <button
                  type="button"
                  disabled={requestingAdmin || Boolean(session.isHumanTakeover)}
                  onClick={() => void handleRequestAdminHandoff()}
                  className="shrink-0 rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {session.isHumanTakeover
                    ? 'Admin Notified'
                    : requestingAdmin
                      ? 'Notifying...'
                      : 'Speak to Admin'}
                </button>
              </div>

              {/* Message Composer */}
              {uploadStage !== 'idle' && (
                <div className="flex items-center gap-2 border-t border-orange-100 bg-orange-50 px-3 py-1.5 text-[11px] font-medium text-[#C86407] shrink-0">
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span>
                    {uploadStage === 'optimizing'
                      ? 'Optimizing image...'
                      : 'Uploading securely for our team...'}
                  </span>
                </div>
              )}
              <form
                onSubmit={(e) => void handleSendMessage(e)}
                className="flex items-center gap-1.5 border-t border-neutral-200 bg-white p-2.5 shrink-0"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic"
                  onChange={(e) => void handleAttachmentSelected(e)}
                  className="hidden"
                  aria-label="Upload payment receipt or photo"
                />
                <button
                  type="button"
                  disabled={uploadStage !== 'idle'}
                  onClick={() => fileInputRef.current?.click()}
                  title="Upload receipt or photo"
                  aria-label="Upload receipt or photo"
                  className="inline-flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-600 hover:border-[#F68B1E] hover:bg-orange-50 hover:text-[#E0760C] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {uploadStage !== 'idle' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#F68B1E]" />
                  ) : (
                    <ImagePlus className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="text"
                  maxLength={2000}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Type a message or caption..."
                  aria-label="Type your live chat message"
                  className="h-10 sm:h-9 min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 text-sm sm:text-xs text-[#282828] placeholder:text-neutral-400 focus:border-[#F68B1E] focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/25"
                />
                <button
                  type="submit"
                  disabled={sending || uploadStage !== 'idle' || !draft.trim()}
                  aria-label="Send message"
                  className="inline-flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg bg-[#F68B1E] text-white hover:bg-[#E0760C] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Fullscreen Image Lightbox */}
      {previewImageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewImageUrl(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImageUrl(null)}
            aria-label="Close image preview"
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={previewImageUrl}
            alt="Full size chat attachment"
            className="max-h-[85vh] max-w-[92vw] rounded-lg object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Floating Live Chat Button */}
      <div className="group flex items-center gap-2.5">
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="hidden sm:inline-flex items-center rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#282828] shadow-md hover:border-[#F68B1E] hover:text-[#E0760C] transition-all duration-200 cursor-pointer whitespace-nowrap"
          >
            {unreadReplies > 0 ? `${unreadReplies} New Reply` : 'Live Chat Support'}
          </button>
        )}

        <div className="relative flex items-center justify-center">
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            aria-label={open ? 'Close live chat' : 'Open live chat support'}
            className={`relative flex h-13 w-13 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-[#F68B1E] text-white shadow-lg ring-4 ring-white/90 hover:bg-[#E0760C] transition-colors duration-200 cursor-pointer ${
              open ? '' : 'animate-chat-blink'
            }`}
          >
            {unreadReplies > 0 && !open && (
              <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-[20px] h-[20px] items-center justify-center rounded-full bg-[#282828] px-1 text-[10px] font-bold text-white ring-2 ring-white tabular-nums">
                {unreadReplies}
              </span>
            )}
            {open ? (
              <X className="h-6 w-6" />
            ) : (
              <MessageCircle className="h-6 w-6 sm:h-7 sm:w-7" strokeWidth={2.2} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
