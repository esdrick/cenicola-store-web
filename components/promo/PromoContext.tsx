"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import {
  DEFAULT_INACTIVE_PROMO_STATE,
  type PromoPaymentMethod,
  type PromoState,
} from "@/lib/promo/types";
import { getPromoThemeStyle } from "@/lib/promo/themes";
import { evaluatePromoWindow } from "@/lib/promo/schedule";
import { applyStorePauseToPromoState } from "@/lib/store-pause/schedule";
import { useStorePause } from "@/components/store/StorePauseContext";
import PromoAnnouncementBar from "./PromoAnnouncementBar";
import PromoPreviewBar from "./PromoPreviewBar";

const PAYMENT_METHOD_STORAGE_KEY = "cenicola_payment_method";
const PREVIEW_FLAG_COOKIE_NAME = "promo_preview_flag";

type PromoContextValue = {
  promoState: PromoState;
  setPromoState: (state: PromoState) => void;
  paymentMethod: PromoPaymentMethod;
  setPaymentMethod: (method: PromoPaymentMethod) => void;
  isPreviewChecking: boolean;
};

const PromoContext = createContext<PromoContextValue>({
  promoState: DEFAULT_INACTIVE_PROMO_STATE,
  setPromoState: () => {},
  paymentMethod: "bcv",
  setPaymentMethod: () => {},
  isPreviewChecking: false,
});

function hasPreviewFlagCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .some((part) => part.trim().startsWith(`${PREVIEW_FLAG_COOKIE_NAME}=1`));
}

export function PromoProvider({
  initialPromoState,
  children,
}: {
  initialPromoState: PromoState;
  children: React.ReactNode;
}) {
  // First client render uses initialPromoState verbatim so it matches SSR HTML (zero hydration mismatch)
  const { pauseState } = useStorePause();
  const [promoState, setPromoState] = useState<PromoState>(initialPromoState);
  const [paymentMethod, setPaymentMethodState] = useState<PromoPaymentMethod>("bcv");
  const [isPreviewChecking, setIsPreviewChecking] = useState<boolean>(true);

  useEffect(() => {
    setPromoState(initialPromoState);
  }, [initialPromoState]);

  // Load persisted payment method preference after mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(PAYMENT_METHOD_STORAGE_KEY);
      if (saved === "divisa" || saved === "bcv") {
        setPaymentMethodState(saved);
      }
    } catch {
      // ignore
    }
  }, []);

  // Resolve preview state on the client ONLY when preview flag cookie is present (0 extra fetches for regular customers)
  useEffect(() => {
    if (!hasPreviewFlagCookie()) {
      setIsPreviewChecking(false);
      return;
    }
    let cancelled = false;
    fetch("/api/promo-preview/state", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.promoState?.isPreview) {
          setPromoState(data.promoState);
        }
      })
      .catch(() => null)
      .finally(() => {
        if (!cancelled) setIsPreviewChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Evaluate startsAt / endsAt on the client after mount and schedule exact boundary transition
  useEffect(() => {
    if (promoState.isPreview) return;
    if (!promoState.discountsActive && !promoState.bannerVisible) return;

    const nowMs = Date.now();
    const evaluated = evaluatePromoWindow({
      bannerActive: promoState.bannerVisible,
      discountsActive: promoState.discountsActive,
      applyToWeb: promoState.applyToWeb,
      startsAt: promoState.startsAt,
      endsAt: promoState.endsAt,
      isPreview: promoState.isPreview,
      now: nowMs,
    });

    if (
      evaluated.discountsLive !== promoState.discountsLive ||
      evaluated.bannerVisible !== promoState.bannerVisible
    ) {
      setPromoState((prev) => ({
        ...prev,
        discountsLive: evaluated.discountsLive,
        bannerVisible: evaluated.bannerVisible,
      }));
    }

    const candidates: number[] = [];
    if (promoState.startsAt) {
      const s = new Date(promoState.startsAt).getTime();
      if (Number.isFinite(s) && s > nowMs) candidates.push(s - nowMs);
    }
    if (promoState.endsAt) {
      const e = new Date(promoState.endsAt).getTime();
      if (Number.isFinite(e) && e > nowMs) candidates.push(e - nowMs);
    }

    if (candidates.length === 0) return;
    const nextDeltaMs = Math.min(...candidates);
    // Avoid 32-bit setTimeout overflow (~24.8 days); cap at 24h
    const MAX_TIMEOUT_MS = 24 * 60 * 60 * 1000;
    if (nextDeltaMs > MAX_TIMEOUT_MS) return;

    const timer = setTimeout(() => {
      const tNow = Date.now();
      setPromoState((prev) => {
        const next = evaluatePromoWindow({
          bannerActive: prev.bannerVisible,
          discountsActive: prev.discountsActive,
          applyToWeb: prev.applyToWeb,
          startsAt: prev.startsAt,
          endsAt: prev.endsAt,
          isPreview: prev.isPreview,
          now: tNow,
        });
        return {
          ...prev,
          discountsLive: next.discountsLive,
          bannerVisible: next.bannerVisible,
        };
      });
    }, nextDeltaMs + 250);

    return () => clearTimeout(timer);
  }, [
    promoState.isPreview,
    promoState.discountsActive,
    promoState.applyToWeb,
    promoState.bannerVisible,
    promoState.startsAt,
    promoState.endsAt,
    promoState.discountsLive,
  ]);

  const setPaymentMethod = useCallback((method: PromoPaymentMethod) => {
    setPaymentMethodState(method);
    try {
      localStorage.setItem(PAYMENT_METHOD_STORAGE_KEY, method);
    } catch {
      // ignore
    }
  }, []);

  const effectivePromoState = useMemo(
    () => applyStorePauseToPromoState(promoState, pauseState),
    [promoState, pauseState]
  );

  const hasAnyPromoActive =
    !pauseState.isEffectivelyPaused &&
    (effectivePromoState.bannerVisible ||
      effectivePromoState.discountsLive ||
      effectivePromoState.isPreview);

  const themeStyle = hasAnyPromoActive
    ? getPromoThemeStyle(effectivePromoState.themePreset)
    : undefined;

  return (
    <PromoContext.Provider
      value={{
        promoState: effectivePromoState,
        setPromoState,
        paymentMethod,
        setPaymentMethod,
        isPreviewChecking,
      }}
    >
      <div
        style={themeStyle}
        className={effectivePromoState.isPreview && !pauseState.isEffectivelyPaused ? "pb-12" : undefined}
      >
        <PromoAnnouncementBar promoState={effectivePromoState} />
        {children}
        {!pauseState.isEffectivelyPaused && <PromoPreviewBar promoState={effectivePromoState} />}
      </div>
    </PromoContext.Provider>
  );
}

export function usePromo() {
  return useContext(PromoContext);
}
