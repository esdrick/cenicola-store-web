import type { PromoState } from "@/lib/promo/types";
import {
  DEFAULT_STORE_PAUSE_MESSAGE,
  DEFAULT_STORE_PAUSE_TITLE,
  VENEZUELA_TZ,
  type StorePauseConfig,
  type StorePauseState,
  type StorePauseStatus,
} from "./types";

function parseTimestamp(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function getVeDateParts(d: Date): { day: number; month: string; monthIndex: number; year: number } {
  const formatter = new Intl.DateTimeFormat("es-VE", {
    timeZone: VENEZUELA_TZ,
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const parts = formatter.formatToParts(d);
  const day = Number(parts.find((p) => p.type === "day")?.value ?? "1");
  const month = (parts.find((p) => p.type === "month")?.value ?? "").toLowerCase();
  const year = Number(parts.find((p) => p.type === "year")?.value ?? "2026");

  const monthIndex = Number(
    new Intl.DateTimeFormat("en-CA", { timeZone: VENEZUELA_TZ, month: "2-digit" }).format(d)
  );
  return { day, month, monthIndex, year };
}

/**
 * Formats the pause date window into a clean editorial Spanish string (Venezuela time).
 */
export function formatStorePausePeriod(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined
): string | null {
  const startMs = parseTimestamp(startsAt);
  const endMs = parseTimestamp(endsAt);

  if (startMs === null && endMs === null) return null;

  if (startMs !== null && endMs !== null) {
    const s = getVeDateParts(new Date(startMs));
    const e = getVeDateParts(new Date(endMs));

    if (s.year === e.year && s.monthIndex === e.monthIndex && s.day === e.day) {
      return `El ${s.day} de ${s.month}`;
    }
    if (s.year === e.year && s.monthIndex === e.monthIndex) {
      return `Del ${s.day} al ${e.day} de ${e.month}`;
    }
    return `Del ${s.day} de ${s.month} al ${e.day} de ${e.month}`;
  }

  if (endMs !== null) {
    const e = getVeDateParts(new Date(endMs));
    return `Hasta el ${e.day} de ${e.month}`;
  }

  if (startMs !== null) {
    const s = getVeDateParts(new Date(startMs));
    return `Desde el ${s.day} de ${s.month}`;
  }

  return null;
}

/**
 * Pure schedule evaluation for Store Pause (Vacation Mode).
 * - If isPaused === false -> inactive
 * - If endsAt <= now -> expired (auto-resumes purchases)
 * - If startsAt > now -> scheduled (not yet paused)
 * - Otherwise -> active (purchases blocked)
 */
export function evaluateStorePauseWindow(
  config: Partial<StorePauseConfig>,
  now: Date | number = Date.now()
): StorePauseState {
  const nowMs = now instanceof Date ? now.getTime() : now;
  const normalized: StorePauseConfig = {
    isPaused: Boolean(config.isPaused),
    title:
      typeof config.title === "string" && config.title.trim()
        ? config.title.trim()
        : DEFAULT_STORE_PAUSE_TITLE,
    message:
      typeof config.message === "string" && config.message.trim()
        ? config.message.trim()
        : DEFAULT_STORE_PAUSE_MESSAGE,
    startsAt: typeof config.startsAt === "string" && config.startsAt.trim() ? config.startsAt : null,
    endsAt: typeof config.endsAt === "string" && config.endsAt.trim() ? config.endsAt : null,
    updatedAt: typeof config.updatedAt === "string" ? config.updatedAt : null,
    updatedBy: typeof config.updatedBy === "string" ? config.updatedBy : null,
  };

  const periodLabel = formatStorePausePeriod(normalized.startsAt, normalized.endsAt);

  if (!normalized.isPaused) {
    return {
      ...normalized,
      isEffectivelyPaused: false,
      status: "inactive",
      periodLabel,
    };
  }

  const startMs = parseTimestamp(normalized.startsAt);
  const endMs = parseTimestamp(normalized.endsAt);

  if (endMs !== null && nowMs >= endMs) {
    return {
      ...normalized,
      isEffectivelyPaused: false,
      status: "expired",
      periodLabel,
    };
  }

  if (startMs !== null && nowMs < startMs) {
    return {
      ...normalized,
      isEffectivelyPaused: false,
      status: "scheduled",
      periodLabel,
    };
  }

  const status: StorePauseStatus = "active";
  return {
    ...normalized,
    isEffectivelyPaused: true,
    status,
    periodLabel,
  };
}

/**
 * Pause takes strict priority over promotions:
 * When the store is effectively paused, the entire promotional experience
 * (banners, badges, tier tables, discounts, and OFERTAS link) is hidden.
 */
export function applyStorePauseToPromoState(
  promoState: PromoState,
  pauseState: Pick<StorePauseState, "isEffectivelyPaused">
): PromoState {
  if (!pauseState.isEffectivelyPaused) {
    return promoState;
  }

  return {
    ...promoState,
    bannerVisible: false,
    discountsLive: false,
  };
}
