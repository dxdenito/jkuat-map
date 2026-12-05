"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { Bell, CheckCheck } from "lucide-react";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { AppNotification } from "@/lib/types";
import { Spinner, cx } from "@/components/ui";

const POLL_MS = 60000;

type NotificationsState = {
  count: number;
  setCount: Dispatch<SetStateAction<number>>;
  refresh: () => Promise<void>;
};

const NotificationsContext = createContext<NotificationsState | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    const data = await api<{ count: number }>("/notifications/unread-count").catch(() => null);
    if (data) setCount(data.count);
  }, []);

  useEffect(() => {
    refresh();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  const value = useMemo(() => ({ count, setCount, refresh }), [count, refresh]);

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications(): NotificationsState {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error("useNotifications must be used inside NotificationsProvider");
  return context;
}

function isInternalLink(link: string | null): link is string {
  return !!link && link.startsWith("/") && !link.startsWith("//");
}

export function NotificationBell() {
  const router = useRouter();
  const { count, setCount } = useNotifications();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    api<AppNotification[]>("/notifications?limit=12")
      .then((data) => {
        if (active) setItems(data);
      })
      .catch(() => {
        if (active) setItems([]);
      });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      active = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (open) setItems(null);
    setOpen(!open);
  }

  function close() {
    setItems(null);
    setOpen(false);
  }

  function openItem(item: AppNotification) {
    if (!item.is_read) {
      setCount((current) => Math.max(0, current - 1));
      api(`/notifications/${item.id}/read`, { method: "POST" }).catch(() => undefined);
    }
    close();
    if (isInternalLink(item.link)) router.push(item.link);
  }

  async function markAll() {
    await api("/notifications/read-all", { method: "POST" }).catch(() => undefined);
    setCount(0);
    setItems((previous) => previous?.map((entry) => ({ ...entry, is_read: true })) ?? previous);
  }

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
        className="relative flex size-10 items-center justify-center rounded-xl border border-line transition-colors hover:bg-brand-soft"
      >
        <Bell className="size-[18px]" />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-on-brand">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            aria-label="Close notifications"
            onClick={close}
            className="absolute inset-0"
          />
          <div className="absolute inset-x-3 top-[calc(env(safe-area-inset-top)+4rem)] flex max-h-[70dvh] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xl md:inset-x-auto md:left-4 md:top-16 md:w-96">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-sm font-semibold">Notifications</p>
              <button
                type="button"
                onClick={markAll}
                disabled={count === 0}
                className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink disabled:opacity-50"
              >
                <CheckCheck className="size-4" />
                Mark all read
              </button>
            </div>

            <div className="overflow-y-auto">
              {items === null && (
                <div className="grid place-items-center py-10 text-muted">
                  <Spinner className="size-5" />
                </div>
              )}
              {items !== null && items.length === 0 && (
                <p className="px-4 py-10 text-center text-sm text-muted">You are all caught up.</p>
              )}
              {items !== null && items.length > 0 && (
                <ul className="divide-y divide-line">
                  {items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => openItem(item)}
                        className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-brand-soft/60"
                      >
                        <span
                          className={cx(
                            "mt-1.5 size-2 shrink-0 rounded-full",
                            item.is_read ? "bg-transparent" : "bg-brand",
                          )}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{item.title}</span>
                          {item.body && (
                            <span className="mt-0.5 line-clamp-2 block text-xs text-muted">
                              {item.body}
                            </span>
                          )}
                          <span className="mt-1 block text-[11px] text-muted">
                            {timeAgo(item.created_at)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}