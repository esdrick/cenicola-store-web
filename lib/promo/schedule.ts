/**
 * Pure schedule evaluator shared by server (`lib/promo/server.ts`) and client (`PromoContext.tsx`).
 *
 * Rules:
 * - `hasEnded = endsAt != null && now >= endsAt`
 * - `discountsLive = applyToWeb && (isPreview || (discountsActive && (startsAt == null || now >= startsAt) && !hasEnded))`
 * - `bannerVisible = isPreview || (bannerActive && !hasEnded)` (does NOT depend on applyToWeb)
 */
export function evaluatePromoWindow(params: {
  bannerActive: boolean;
  discountsActive: boolean;
  applyToWeb?: boolean;
  startsAt: string | Date | null;
  endsAt: string | Date | null;
  isPreview?: boolean;
  now?: Date | number;
}): {
  bannerVisible: boolean;
  discountsLive: boolean;
  hasEnded: boolean;
} {
  const applyToWeb = params.applyToWeb ?? true;
  const nowMs =
    params.now instanceof Date
      ? params.now.getTime()
      : typeof params.now === "number"
      ? params.now
      : Date.now();

  const startMs =
    params.startsAt instanceof Date
      ? params.startsAt.getTime()
      : params.startsAt
      ? new Date(params.startsAt).getTime()
      : null;

  const endMs =
    params.endsAt instanceof Date
      ? params.endsAt.getTime()
      : params.endsAt
      ? new Date(params.endsAt).getTime()
      : null;

  const validStartMs = startMs !== null && Number.isFinite(startMs) ? startMs : null;
  const validEndMs = endMs !== null && Number.isFinite(endMs) ? endMs : null;

  const hasEnded = validEndMs !== null && nowMs >= validEndMs;
  const afterStart = validStartMs === null || nowMs >= validStartMs;

  if (params.isPreview) {
    return {
      bannerVisible: true,
      discountsLive: Boolean(applyToWeb),
      hasEnded,
    };
  }

  return {
    bannerVisible: Boolean(params.bannerActive && !hasEnded),
    discountsLive: Boolean(params.discountsActive && applyToWeb && afterStart && !hasEnded),
    hasEnded,
  };
}
