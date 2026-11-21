"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

type PromoCountdownProps = {
  startsAt: string | null;
  endsAt: string | null;
  discountsLive: boolean;
  compact?: boolean;
};

type CountdownDisplay = {
  label: string;
  formatted: string;
};

function computeCountdown(
  startsAt: string | null,
  endsAt: string | null,
  discountsLive: boolean,
  nowMs: number
): CountdownDisplay | null {
  let targetMs: number | null = null;
  let label = "";

  if (!discountsLive && startsAt) {
    const startMs = new Date(startsAt).getTime();
    if (Number.isFinite(startMs) && startMs > nowMs) {
      targetMs = startMs;
      label = "Empieza en";
    }
  } else if (discountsLive && endsAt) {
    const endMs = new Date(endsAt).getTime();
    if (Number.isFinite(endMs) && endMs > nowMs) {
      targetMs = endMs;
      label = "Termina en";
    }
  }

  if (targetMs === null) return null;

  const diffSeconds = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const days = Math.floor(diffSeconds / 86400);
  const hours = Math.floor((diffSeconds % 86400) / 3600);
  const minutes = Math.floor((diffSeconds % 3600) / 60);
  const seconds = diffSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, "0");

  const formatted =
    days > 0
      ? `${days}d ${pad(hours)}h ${pad(minutes)}m`
      : `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;

  return { label, formatted };
}

export default function PromoCountdown({
  startsAt,
  endsAt,
  discountsLive,
  compact = false,
}: PromoCountdownProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  const hasRelevantDate = Boolean((!discountsLive && startsAt) || (discountsLive && endsAt));

  useEffect(() => {
    if (!hasRelevantDate) return;
    setNowMs(Date.now());
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [hasRelevantDate]);

  if (!hasRelevantDate) return null;

  // Before client hydration, render a fixed-width invisible placeholder so SSR height/width never shifts
  if (nowMs === null) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex items-center gap-1 font-mono tabular-nums opacity-0 select-none ${
          compact ? "text-[10px]" : "text-xs"
        }`}
      >
        <Clock className="w-3 h-3 shrink-0" />
        <span>Termina en 00d 00h 00m</span>
      </span>
    );
  }

  const display = computeCountdown(startsAt, endsAt, discountsLive, nowMs);
  if (!display) return null;

  return (
    <span
      className={`inline-flex items-center gap-1 font-mono tabular-nums whitespace-nowrap ${
        compact ? "text-[10px] sm:text-[11px]" : "text-xs sm:text-sm"
      }`}
    >
      <Clock className="w-3 h-3 shrink-0 opacity-85" />
      <span>
        {display.label}{" "}
        <strong className="font-semibold tracking-tight">{display.formatted}</strong>
      </span>
    </span>
  );
}
