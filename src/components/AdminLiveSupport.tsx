import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Send,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { playChatChime } from '../lib/sound';
import { buildWhatsAppLink } from '../lib/format';
import type { ChatMessageRecord, ChatSessionRecord } from '../lib/types';

interface AdminLiveSupportProps {
  adminFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onUnauthorized: () => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
  onTotalUnreadChange?: (count: number) => void;
}

type SessionFilter = 'all' | 'open' | 'resolved';

interface RawRealtimeMessage {
  id: string;
  session_id: string;
  sender_role: string;
  message_text: string;
  created_at: string | null;
}

function mergeMessageIdempotent(
  prev: ChatMessageRecord[],
  incoming: ChatMessageRecord,
): ChatMessageRecord[] {
  if (prev.some((m) => m.id === incoming.id)) return prev;
  return [...prev, incoming].sort((a, b) => {
    const aMs = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bMs = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return aMs - bMs;
  });
}

function formatShortTimestamp(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString('en-NG', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }
  return date.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
  });
}

export function AdminLiveSupport({
  adminFetch,
  onUnauthorized,
  showToast,
  onTotalUnreadChange,
}: AdminLiveSupportProps) {
  const [sessions, setSessions] = useState<ChatSessionRecord[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [filter, setFilter] = useState<SessionFilter>('all');

  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [setupNotice, setSetupNotice] = useState('');

  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const activeSessionIdRef = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  useEffect(() => {
    const totalUnread = sessions.reduce((sum, s) => sum + (s.unreadAdmin || 0), 0);
    onTotalUnreadChange?.(totalUnread);
  }, [sessions, onTotalUnreadChange]);

  const scrollToBottom = useCallback(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, activeSessionId, scrollToBottom]);

  const loadSessions = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/chat/sessions');
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (res.status === 409) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        setSetupNotice(
          errBody?.error || 'Live chat tables are not set up yet. Run the SQL script in Supabase.',
        );
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { sessions: ChatSessionRecord[] };
      setSetupNotice('');
      setSessions(data.sessions || []);
    } catch {
      // ignore transient network errors
    } finally {
      setLoadingSessions(false);
    }
  }, [adminFetch, onUnauthorized]);

  const loadMessages = useCallback(
    async (sessionId: string) => {
      setLoadingMessages(true);
      try {
        const res = await adminFetch(`/api/admin/chat/sessions/${encodeURIComponent(sessionId)}/messages`);
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          session: ChatSessionRecord;
          messages: ChatMessageRecord[];
        };
        setMessages(data.messages || []);
        setSessions((prev) =>
          prev.map((s) => (s.id === data.session.id ? data.session : s)),
        );
      } catch {
        showToast('Could not load chat messages.', 'error');
      } finally {
        setLoadingMessages(false);
      }
    },
    [adminFetch, onUnauthorized, showToast],
  );

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const handleSelectSession = (sessionId: string) => {
    setActiveSessionId(sessionId);
    setReplyText('');
    void loadMessages(sessionId);
  };

  // Real-time subscription for incoming customer messages and session changes
  useEffect(() => {
    if (!supabase) return;

    const channel = supabase
      .channel('admin-live-support-inbox')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
        },
        (payload) => {
          const row = payload.new as RawRealtimeMessage;
          if (!row?.id || !row.session_id) return;

          const incoming: ChatMessageRecord = {
            id: row.id,
            sessionId: row.session_id,
            senderRole: row.sender_role === 'admin' ? 'admin' : 'customer',
            messageText: row.message_text || '',
            createdAt: row.created_at || new Date().toISOString(),
          };

          if (incoming.senderRole === 'customer') {
            playChatChime('admin');
          }

          if (activeSessionIdRef.current === incoming.sessionId) {
            setMessages((prev) => mergeMessageIdempotent(prev, incoming));
            if (incoming.senderRole === 'customer') {
              void adminFetch(
                `/api/admin/chat/sessions/${encodeURIComponent(incoming.sessionId)}`,
                {
                  method: 'PATCH',
                  body: JSON.stringify({ clearUnread: true }),
                },
              ).catch(() => {});
            }
          }

          void loadSessions();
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
          void loadSessions();
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void loadSessions();
        }
      });

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [adminFetch, loadSessions]);

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSessionId) return;
    const text = replyText.trim();
    if (!text || sending) return;

    setSending(true);
    try {
      const res = await adminFetch(
        `/api/admin/chat/sessions/${encodeURIComponent(activeSessionId)}/reply`,
        {
          method: 'POST',
          body: JSON.stringify({ messageText: text }),
        },
      );
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || 'Could not send reply.');
      }
      const data = (await res.json()) as {
        message: ChatMessageRecord;
        session: ChatSessionRecord;
      };
      setReplyText('');
      setMessages((prev) => mergeMessageIdempotent(prev, data.message));
      setSessions((prev) =>
        [data.session, ...prev.filter((s) => s.id !== data.session.id)].sort((a, b) => {
          const aMs = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
          const bMs = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
          return bMs - aMs;
        }),
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send reply.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleToggleStatus = async (session: ChatSessionRecord) => {
    const nextStatus = session.status === 'resolved' ? 'open' : 'resolved';
    setUpdatingStatus(true);
    try {
      const res = await adminFetch(
        `/api/admin/chat/sessions/${encodeURIComponent(session.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus, clearUnread: true }),
        },
      );
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Update failed');
      const data = (await res.json()) as { session: ChatSessionRecord };
      setSessions((prev) => prev.map((s) => (s.id === data.session.id ? data.session : s)));
      showToast(
        nextStatus === 'resolved'
          ? `Chat with ${session.customerName} marked Resolved.`
          : `Chat with ${session.customerName} reopened.`,
      );
    } catch {
      showToast('Unable to update chat status.', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const filteredSessions = sessions.filter((s) => {
    if (filter === 'open') return s.status === 'open';
    if (filter === 'resolved') return s.status === 'resolved';
    return true;
  });

  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;
  const openCount = sessions.filter((s) => s.status === 'open').length;
  const resolvedCount = sessions.filter((s) => s.status === 'resolved').length;

  return (
    <section className="rounded-lg bg-white shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-5 py-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#282828]">
            Live Support Inbox ({sessions.length})
          </h2>
          <p className="text-xs text-neutral-500">
            Real-time customer conversations powered by Supabase Realtime
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSessions()}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 text-xs font-semibold text-[#282828] hover:bg-neutral-100 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {setupNotice && (
        <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          {setupNotice}
        </div>
      )}

      {/* Split-Screen Responsive Inbox */}
      <div className="grid grid-cols-1 md:grid-cols-[270px_1fr] lg:grid-cols-[320px_1fr] min-h-[460px] h-[min(680px,calc(100dvh-14rem))]">
        {/* Left Pane: Conversation List */}
        <div
          className={`flex flex-col border-r border-neutral-100 overflow-hidden ${
            activeSession ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="flex items-center gap-1 border-b border-neutral-100 bg-neutral-50/70 p-2">
            {(
              [
                { id: 'all', label: `All (${sessions.length})` },
                { id: 'open', label: `Open (${openCount})` },
                { id: 'resolved', label: `Resolved (${resolvedCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`flex-1 rounded px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filter === opt.id
                    ? 'bg-white text-[#282828] shadow-sm'
                    : 'text-neutral-600 hover:text-[#282828]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100">
            {loadingSessions ? (
              <p className="p-6 text-center text-xs text-neutral-500">Loading conversations...</p>
            ) : filteredSessions.length === 0 ? (
              <p className="p-8 text-center text-xs text-neutral-500">
                No {filter === 'all' ? '' : `${filter} `}live support conversations yet.
              </p>
            ) : (
              filteredSessions.map((sess) => {
                const isSelected = sess.id === activeSessionId;
                const hasUnread = (sess.unreadAdmin || 0) > 0;
                return (
                  <button
                    key={sess.id}
                    type="button"
                    onClick={() => handleSelectSession(sess.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-orange-50/80 border-l-3 border-l-[#F68B1E]'
                        : hasUnread
                          ? 'bg-emerald-50/40 hover:bg-neutral-50'
                          : 'hover:bg-neutral-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {hasUnread && (
                          <span
                            aria-label="Unread message"
                            className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500 shrink-0"
                          />
                        )}
                        <p
                          className={`text-sm truncate ${
                            hasUnread ? 'font-bold text-[#282828]' : 'font-semibold text-[#282828]'
                          }`}
                        >
                          {sess.customerName}
                        </p>
                      </div>
                      <span className="text-[11px] text-neutral-400 shrink-0 whitespace-nowrap">
                        {formatShortTimestamp(sess.updatedAt)}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="text-xs text-neutral-600 truncate">
                        {sess.lastMessage || 'Started a live chat'}
                      </p>
                      {hasUnread ? (
                        <span className="inline-flex min-w-[20px] h-5 items-center justify-center rounded-full bg-[#F68B1E] px-1.5 text-[10px] font-bold text-white tabular-nums shrink-0">
                          {sess.unreadAdmin}
                        </span>
                      ) : (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${
                            sess.status === 'resolved'
                              ? 'bg-neutral-100 text-neutral-600'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {sess.status === 'resolved' ? 'Resolved' : 'Open'}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Active Chat Window */}
        <div
          className={`flex flex-col overflow-hidden bg-[#ECE5DD]/35 ${
            activeSession ? 'flex' : 'hidden md:flex'
          }`}
        >
          {!activeSession ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-sm text-neutral-400">
                <MessageCircle className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-[#282828]">Select a conversation</p>
              <p className="text-xs text-neutral-500 max-w-xs">
                Pick a customer from the left list to view their history and reply in real time.
              </p>
            </div>
          ) : (
            <>
              {/* Active Chat Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-white px-4 py-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveSessionId(null)}
                    aria-label="Back to conversations"
                    className="md:hidden rounded-md p-1.5 text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-[#282828] truncate">
                        {activeSession.customerName}
                      </p>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          activeSession.status === 'resolved'
                            ? 'bg-neutral-100 text-neutral-600'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {activeSession.status === 'resolved' ? 'Resolved' : 'Open'}
                      </span>
                    </div>
                    {activeSession.customerPhone && (
                      <p className="text-[11px] text-neutral-500 tabular-nums">
                        {activeSession.customerPhone}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {activeSession.customerPhone && (
                    <a
                      href={buildWhatsAppLink(
                        activeSession.customerPhone,
                        `Hello ${activeSession.customerName}, following up from Hosanna Bakery & Gifted Collections Live Support.`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-md bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>WhatsApp</span>
                    </a>
                  )}

                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => void handleToggleStatus(activeSession)}
                    className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                      activeSession.status === 'resolved'
                        ? 'border-neutral-300 bg-white text-[#282828] hover:bg-neutral-100'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    {activeSession.status === 'resolved' ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Reopen</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Mark Resolved</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                {loadingMessages ? (
                  <p className="text-center text-xs text-neutral-500 py-6">Loading messages...</p>
                ) : messages.length === 0 ? (
                  <p className="text-center text-xs text-neutral-500 py-6">
                    No messages in this conversation yet.
                  </p>
                ) : (
                  messages.map((msg) => {
                    const isAdmin = msg.senderRole === 'admin';
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[78%] rounded-xl px-3.5 py-2 text-xs leading-relaxed shadow-sm ${
                            isAdmin
                              ? 'rounded-tr-sm bg-[#282828] text-white'
                              : 'rounded-tl-sm bg-white text-[#282828]'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{msg.messageText}</p>
                          <p
                            className={`mt-1 text-right text-[10px] ${
                              isAdmin ? 'text-neutral-300' : 'text-neutral-500'
                            }`}
                          >
                            {formatShortTimestamp(msg.createdAt)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              {/* Reply Composer */}
              <form
                onSubmit={(e) => void handleSendReply(e)}
                className="flex items-end gap-2 border-t border-neutral-200 bg-white p-3 shrink-0"
              >
                <textarea
                  rows={1}
                  maxLength={2000}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendReply(e);
                    }
                  }}
                  placeholder={`Reply to ${activeSession.customerName}...`}
                  aria-label="Reply to customer"
                  className="max-h-28 min-h-[40px] sm:min-h-[38px] flex-1 resize-none rounded-lg border border-neutral-300 px-3 py-2 text-sm sm:text-xs text-[#282828] placeholder:text-neutral-400 focus:border-[#F68B1E] focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/25"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-[#F68B1E] px-4 text-xs font-semibold text-white hover:bg-[#E0760C] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{sending ? 'Sending...' : 'Send'}</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
