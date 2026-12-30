"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  DEFAULT_INACTIVE_STORE_PAUSE_STATE,
  type StorePauseState,
} from "@/lib/store-pause/types";
import { evaluateStorePauseWindow } from "@/lib/store-pause/schedule";
import { StorePauseAnnouncementBar } from "./StorePauseBanner";

type StorePauseContextValue = {
  pauseState: StorePauseState;
  setPauseState: (state: StorePauseState) => void;
  refreshPauseState: () => Promise<StorePauseState | null>;
};

const StorePauseContext = createContext<StorePauseContextValue>({
  pauseState: DEFAULT_INACTIVE_STORE_PAUSE_STATE,
  setPauseState: () => {},
  refreshPauseState: async () => null,
});

export function StorePauseProvider({
  initialPauseState,
  children,
}: {
  initialPauseState: StorePauseState;
  children: React.ReactNode;
}) {
  // First client render uses initialPauseState verbatim so it matches SSR HTML (zero hydration mismatch)
  const [pauseState, setPauseState] = useState<StorePauseState>(initialPauseState);

  useEffect(() => {
    setPauseState(initialPauseState);
  }, [initialPauseState]);

  const refreshPauseState = useCallback(async (): Promise<StorePauseState | null> => {
    try {
      const res = await fetch("/api/store/status", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as { pauseState?: StorePauseState };
      if (data?.pauseState) {
        setPauseState(data.pauseState);
        return data.pauseState;
      }
    } catch {
      // Ignore transient network errors
    }
    return null;
  }, []);

  // Evaluate startsAt / endsAt on client and schedule exact boundary transition
  useEffect(() => {
    if (!pauseState.isPaused) return;

    const nowMs = Date.now();
    const evaluated = evaluateStorePauseWindow(
      {
        isPaused: pauseState.isPaused,
        title: pauseState.title,
        message: pauseState.message,
        startsAt: pauseState.startsAt,
        endsAt: pauseState.endsAt,
        updatedAt: pauseState.updatedAt,
        updatedBy: pauseState.updatedBy,
      },
      nowMs
    );
    if (
      evaluated.isEffectivelyPaused !== pauseState.isEffectivelyPaused ||
      evaluated.status !== pauseState.status
    ) {
      setPauseState(evaluated);
    }

    const candidates: number[] = [];
    if (pauseState.startsAt) {
      const s = new Date(pauseState.startsAt).getTime();
      if (Number.isFinite(s) && s > nowMs) candidates.push(s - nowMs);
    }
    if (pauseState.endsAt) {
      const e = new Date(pauseState.endsAt).getTime();
      if (Number.isFinite(e) && e > nowMs) candidates.push(e - nowMs);
    }

    if (candidates.length === 0) return;
    const nextDeltaMs = Math.min(...candidates);
    const MAX_TIMEOUT_MS = 24 * 60 * 60 * 1000;
    if (nextDeltaMs > MAX_TIMEOUT_MS) return;

    const timer = setTimeout(() => {
      setPauseState((prev) => evaluateStorePauseWindow(prev, Date.now()));
    }, nextDeltaMs + 250);

    return () => clearTimeout(timer);
  }, [
    pauseState.isPaused,
    pauseState.title,
    pauseState.message,
    pauseState.startsAt,
    pauseState.endsAt,
    pauseState.updatedAt,
    pauseState.updatedBy,
    pauseState.isEffectivelyPaused,
    pauseState.status,
  ]);

  return (
    <StorePauseContext.Provider
      value={{
        pauseState,
        setPauseState,
        refreshPauseState,
      }}
    >
      <StorePauseAnnouncementBar pauseState={pauseState} />
      {children}
    </StorePauseContext.Provider>
  );
}

export function useStorePause() {
  return useContext(StorePauseContext);
}
