"use client";

import { useEffect, useState } from "react";

import type { CurriculumListResult } from "@/lib/academics/client";

export type CurriculumListState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; data: T[] };

/**
 * Loads one curriculum resource list and re-fetches whenever reloadKey
 * changes (callers build reloadKey from the backend-affecting filters only —
 * e.g. include_inactive, or the CurriculumSubject structured filters —
 * never from client-side-only search text).
 *
 * The "reset to loading when the key changes" step happens directly during
 * render (React's documented pattern for adjusting state from a changed
 * derived value), not inside the effect, since unconditionally calling
 * setState synchronously in an effect body causes cascading renders. The
 * effect itself only calls setState from its async .then()/.catch()
 * callbacks, which is the safe, established pattern already used elsewhere
 * in this codebase (see AssessmentList).
 */
export function useCurriculumList<T>(
  reloadKey: string,
  load: (signal: AbortSignal) => Promise<CurriculumListResult<T>>,
  describeError: (status: number) => string,
): { state: CurriculumListState<T>; reload: () => void } {
  const [attempt, setAttempt] = useState(0);
  const effectiveKey = `${reloadKey}::${attempt}`;
  const [committedKey, setCommittedKey] = useState(effectiveKey);
  const [state, setState] = useState<CurriculumListState<T>>({
    status: "loading",
  });

  if (committedKey !== effectiveKey) {
    setCommittedKey(effectiveKey);
    setState({ status: "loading" });
  }

  useEffect(() => {
    const controller = new AbortController();

    load(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState(
          result.ok
            ? { status: "loaded", data: result.data }
            : { status: "error", message: describeError(result.status) },
        );
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState({ status: "error", message: describeError(0) });
      });

    return () => controller.abort();
    // Only effectiveKey should drive a refetch — load/describeError close
    // over the latest filters already and are not stable identities.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveKey]);

  return { state, reload: () => setAttempt((value) => value + 1) };
}

export function describeCurriculumListError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Curriculum configuration is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load this curriculum data. Please try again.";
}
