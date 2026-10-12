"use client";

import { useEffect, useState } from "react";
import type { TeacherClassPageResult } from "@/lib/academics/client";

type PageState<T> =
  | { status: "loading" }
  | { status: "loaded"; data: T }
  | { status: "error"; code: number };

export function useTeacherClassPage<T>(contextKey: string, load: (signal: AbortSignal) => Promise<TeacherClassPageResult<T>>) {
  const [retry, setRetry] = useState(0);
  const key = `${contextKey}:${retry}`;
  const [snapshot, setSnapshot] = useState<{ key: string; state: PageState<T> }>({ key, state: { status: "loading" } });
  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    load(controller.signal).then((result) => {
      if (!current || controller.signal.aborted) return;
      setSnapshot({ key, state: result.ok ? { status: "loaded", data: result.data } : { status: "error", code: result.status } });
    }).catch((error: unknown) => {
      if (!current || controller.signal.aborted) return;
      if (typeof error === "object" && error !== null && "name" in error && error.name === "AbortError") return;
      setSnapshot({ key, state: { status: "error", code: 503 } });
    });
    return () => { current = false; controller.abort(); };
  }, [key, load]);
  // Hide old records before effect cleanup, including on pagination/retry.
  const state: PageState<T> = snapshot.key === key ? snapshot.state : { status: "loading" };
  return { state, reload: () => setRetry((value) => value + 1) };
}
