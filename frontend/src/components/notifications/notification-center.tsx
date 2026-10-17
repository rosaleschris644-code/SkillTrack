"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { loadNotifications, markNotificationRead } from "@/lib/notifications/client";
import type { NotificationItem } from "@/lib/notifications/types";

function errorMessage(status: number, reading = false): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Notifications are unavailable for this account.";
  if (status === 404) return reading ? "This notification is no longer available. Refresh the list." : "Notifications are not available on this server yet.";
  if (status === 502) return "The notification response could not be validated.";
  if (reading) return "This notification could not be marked as read. Please try again.";
  return "Notifications could not be loaded. Please try again.";
}

const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

function RecipientCenter() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const controller = useRef<AbortController | null>(null);
  const readController = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const refreshRef = useRef<HTMLButtonElement>(null);

  function cancel() {
    controller.current?.abort(); controller.current = null;
    readController.current?.abort(); readController.current = null;
  }
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancel(); };
  }, []);
  useEffect(() => {
    if ((announcement || error) && reading === null) refreshRef.current?.focus();
  }, [announcement, error, reading]);

  async function load(next?: string) {
    if (controller.current || readController.current) return;
    const current = new AbortController();
    controller.current = current;
    setLoading(true); setError(null); setAnnouncement("");
    // Refresh never leaves an old inbox presented as current after failure.
    if (!next) { setItems([]); setCursor(null); }
    try {
      const result = await loadNotifications(current.signal, next);
      if (!mounted.current || current.signal.aborted || controller.current !== current) return;
      if (result.ok) {
        setItems((previous) => next ? [...previous, ...result.data.results.filter((row) => !previous.some((p) => p.id === row.id))] : result.data.results);
        setCursor(result.data.next_cursor);
      } else { setItems([]); setCursor(null); setError(errorMessage(result.status)); }
    } catch {
      if (mounted.current && !current.signal.aborted && controller.current === current) {
        setItems([]); setCursor(null); setError(errorMessage(503));
      }
    } finally {
      if (mounted.current && controller.current === current) { controller.current = null; setLoading(false); }
    }
  }

  async function markRead(item: NotificationItem) {
    if (controller.current || readController.current) return;
    const current = new AbortController(); readController.current = current;
    setReading(item.id); setError(null); setAnnouncement("");
    try {
      const result = await markNotificationRead(item.id, current.signal);
      if (!mounted.current || current.signal.aborted || readController.current !== current) return;
      if (result.ok) {
        // Only the server-confirmed receipt changes; never replace a known message with unrelated data.
        setItems((previous) => previous.map((row) => row.id === item.id ? { ...row, read_at: result.data.read_at } : row));
        setAnnouncement("Notification marked as read.");
      } else {
        if ([401, 403, 404].includes(result.status)) { setItems([]); setCursor(null); }
        setError(errorMessage(result.status, true));
      }
    } catch {
      if (mounted.current && !current.signal.aborted) setError(errorMessage(503, true));
    } finally {
      if (mounted.current && readController.current === current) { readController.current = null; setReading(null); }
    }
  }

  function changeOpen(value: boolean) {
    setOpen(value);
    if (value) void load();
    else { cancel(); setItems([]); setCursor(null); setError(null); setLoading(false); setReading(null); setAnnouncement(""); }
  }
  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger render={<Button variant="outline" size="icon" className="size-11 shrink-0" aria-label="Open notifications" />}>
      <Bell aria-hidden="true" className="size-4" />
    </DialogTrigger>
    <DialogContent className="max-w-xl dark:border-sky-900/50">
      <DialogHeader className="pr-14">
        <DialogTitle>Notifications</DialogTitle>
        <DialogDescription>Updates for your account. Open or refresh to check for new notifications.</DialogDescription>
      </DialogHeader>
      <DialogBody className="min-w-0">
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">Opening this list does not mark notifications as read.</p>
          <Button ref={refreshRef} variant="outline" disabled={loading || reading !== null} onClick={() => void load()} className="min-h-11 shrink-0">Refresh</Button>
        </div>
        {loading ? <p role="status">Loading notifications…</p> : null}
        {error ? <div role="alert" className="mb-4 rounded-xl border border-border p-3 text-sm"><p>{error}</p>
          <Button variant="outline" className="mt-3 min-h-11" disabled={loading || reading !== null} onClick={() => void load()}>Retry</Button></div> : null}
        {!loading && !error && items.length === 0 ? <p className="py-6 text-sm text-muted-foreground">No notifications yet.</p> : null}
        <p role="status" className="sr-only">{announcement}</p>
        {items.length > 0 ? <ul aria-label="Notifications" className="divide-y divide-border">
          {items.map((item) => <li key={item.id} className="min-w-0 py-4">
            <p className="text-xs font-medium text-muted-foreground">{item.read_at ? "Read" : "Unread"}</p>
            <Link href={item.href} onClick={() => changeOpen(false)} className="mt-1 inline-block min-h-11 max-w-full break-words py-2 text-sm font-semibold text-sky-900 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-200">{item.title}</Link>
            <p className="break-words text-sm leading-6 text-muted-foreground">{item.detail}</p>
            <time dateTime={item.occurred_at} className="mt-2 block text-xs text-muted-foreground">{date.format(new Date(item.occurred_at))}</time>
            {!item.read_at ? <Button variant="outline" className="mt-3 min-h-11" disabled={loading || reading !== null} onClick={() => void markRead(item)} aria-label={`Mark as read: ${item.title}`}>{reading === item.id ? "Saving…" : "Mark as read"}</Button> : null}
          </li>)}
        </ul> : null}
        {cursor ? <Button variant="outline" disabled={loading || reading !== null} className="mt-4 min-h-11" onClick={() => void load(cursor)}>Load more</Button> : null}
      </DialogBody>
    </DialogContent>
  </Dialog>;
}

export function NotificationCenter() {
  const { user, status, isLoggingOut } = useAuth();
  if (status !== "authenticated" || isLoggingOut || !user || !["ADMIN", "TEACHER", "STUDENT", "PARENT"].includes(user.role)) return null;
  return <RecipientCenter key={`${user.id}:${user.role}`} />;
}
