import type { PromoGroupData, PromoPaymentMethod, PromoState } from "./types";

export type PricingCartItemInput = {
  variantId?: string;
  productId?: string;
  productType?: string | null;
  quantity: number;
  priceBcv: number;
  priceDivisa?: number | null;
  priceBundleBcv?: number | null;
  priceBundleDivisa?: number | null;
  priceMayorBcv?: number | null;
  priceMayorDivisa?: number | null;
};

export type CalculatedCartLine = {
  variantId?: string;
  productId?: string;
  quantity: number;
  originalUnitPrice: number;
  finalUnitPrice: number;
  originalSubtotal: number;
  finalSubtotal: number;
  promoGroupId: string | null;
  promoGroupName: string | null;
  promoTier: 3 | 6 | null;
  savings: number;
  hasPromo: boolean;
};

export type PromoGroupCartSummary = {
  groupId: string;
  groupName: string;
  totalQuantity: number;
  activeTier: 3 | 6 | null;
  nextTier: 3 | 6 | null;
  remainingForNextTier: number;
  nextTierPrice: number | null;
  currentTierPrice: number | null;
  hasPrice3: boolean;
  hasPrice6: boolean;
};

export type CalculatedCartResult = {
  items: CalculatedCartLine[];
  subtotalOriginal: number;
  totalSavings: number;
  total: number;
  groupSummaries: PromoGroupCartSummary[];
};

/**
 * Converts a USD decimal value to integer cents safely without floating point drift.
 */
export function toCents(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100);
}

/**
 * Converts integer cents back to a 2-decimal USD number.
 */
export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/**
 * Business rule: order total in USD ALWAYS rounds UP to the next whole dollar integer.
 * Matches legacy HEAD behavior (Math.ceil(totalUsd)).
 */
export function roundUpUsdTotal(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.ceil(n);
}

/**
 * Normalizes product.type or PromoGroupCategory.categoryId for matching.
 */
export function normalizeProductType(type: string | null | undefined): string {
  return (type ?? "").trim().toLowerCase();
}

/**
 * Converts boolean isDivisas flag to PromoPaymentMethod.
 */
export function toPromoPaymentMethod(isDivisas: boolean): PromoPaymentMethod {
  return isDivisas ? "divisa" : "bcv";
}

/**
 * Finds the highest-priority (lowest sortOrder) promo group matching a product.type.
 */
export function findPromoGroup(
  productType: string | null | undefined,
  promoState: PromoState | null | undefined
): PromoGroupData | null {
  if (!promoState || !promoState.groups || promoState.groups.length === 0) {
    return null;
  }
  const normalized = normalizeProductType(productType);
  if (!normalized) return null;

  const sortedGroups = [...promoState.groups].sort((a, b) => a.sortOrder - b.sortOrder);
  for (const group of sortedGroups) {
    if (group.normalizedTypes.some((t) => normalizeProductType(t) === normalized)) {
      return group;
    }
  }
  return null;
}

/**
 * Returns the 3+ and 6+ promo prices (in USD) for a group under the given payment method.
 */
export function getGroupTierPrices(
  group: PromoGroupData,
  paymentMethod: PromoPaymentMethod
): { price3: number | null; price6: number | null } {
  if (paymentMethod === "divisa") {
    return {
      price3: group.price3Divisa !== null && group.price3Divisa > 0 ? group.price3Divisa : null,
      price6: group.price6Divisa !== null && group.price6Divisa > 0 ? group.price6Divisa : null,
    };
  }
  return {
    price3: group.price3Bcv !== null && group.price3Bcv > 0 ? group.price3Bcv : null,
    price6: group.price6Bcv !== null && group.price6Bcv > 0 ? group.price6Bcv : null,
  };
}

function pickPositiveCents(primary: number | null | undefined, ...fallbacks: Array<number | null | undefined>): number {
  const p = toCents(primary);
  if (p > 0) return p;
  for (const fb of fallbacks) {
    const f = toCents(fb);
    if (f > 0) return f;
  }
  return 0;
}

/**
 * Computes the regular (non-promo) unit price in cents for an item, matching existing store volume pricing:
 * - totalCartCount >= 6 -> mayor price (fallback to base)
 * - totalCartCount >= 3 -> bundle price (fallback to base)
 * - otherwise -> base price
 * Never exceeds the base price (lowest of base and existing volume price).
 */
function computeExistingNonPromoUnitPriceCents(
  item: PricingCartItemInput,
  paymentMethod: PromoPaymentMethod,
  totalCartCount: number
): number {
  const baseBcvCents = toCents(item.priceBcv);
  const baseDivisaCents = pickPositiveCents(item.priceDivisa, item.priceBcv);

  if (paymentMethod === "divisa") {
    const bundleCents = pickPositiveCents(item.priceBundleDivisa, item.priceDivisa, item.priceBcv);
    const mayorCents = pickPositiveCents(item.priceMayorDivisa, item.priceDivisa, item.priceBcv);

    if (totalCartCount >= 6) {
      return Math.min(baseDivisaCents, mayorCents);
    }
    if (totalCartCount >= 3) {
      return Math.min(baseDivisaCents, bundleCents);
    }
    return baseDivisaCents;
  }

  const bundleCents = pickPositiveCents(item.priceBundleBcv, item.priceBcv);
  const mayorCents = pickPositiveCents(item.priceMayorBcv, item.priceBcv);

  if (totalCartCount >= 6) {
    return Math.min(baseBcvCents, mayorCents);
  }
  if (totalCartCount >= 3) {
    return Math.min(baseBcvCents, bundleCents);
  }
  return baseBcvCents;
}

/**
 * Resolves the candidate promotional unit price (in cents) and tier for a group given the TOTAL cart quantity.
 */
function resolveGroupPromoPriceCents(
  group: PromoGroupData,
  totalCartCount: number,
  paymentMethod: PromoPaymentMethod
): { priceCents: number | null; tier: 3 | 6 | null } {
  if (totalCartCount < 3) {
    return { priceCents: null, tier: null };
  }

  const { price3, price6 } = getGroupTierPrices(group, paymentMethod);
  const price3Cents = price3 !== null ? toCents(price3) : 0;
  const price6Cents = price6 !== null ? toCents(price6) : 0;

  if (totalCartCount >= 6) {
    if (price6Cents > 0) {
      return { priceCents: price6Cents, tier: 6 };
    }
    if (price3Cents > 0) {
      return { priceCents: price3Cents, tier: 3 };
    }
    return { priceCents: null, tier: null };
  }

  // 3 <= totalCartCount <= 5
  if (price3Cents > 0) {
    return { priceCents: price3Cents, tier: 3 };
  }

  return { priceCents: null, tier: null };
}

/**
 * Single source of truth for cart & order pricing.
 * Uses integer cents arithmetic to avoid floating-point errors.
 * Volume tiers (3+ paquete, 6+ mayor) are ALWAYS decided by totalCartCount across all items in the cart.
 */
export function calculateCart(
  items: PricingCartItemInput[],
  promoState: PromoState | null | undefined,
  paymentMethod: PromoPaymentMethod
): CalculatedCartResult {
  const safeItems = Array.isArray(items) ? items : [];
  const totalCartCount = safeItems.reduce((sum, item) => sum + Math.max(0, Math.floor(item.quantity || 0)), 0);

  const isPromoEnabled = Boolean(
    promoState &&
      promoState.applyToWeb !== false &&
      (promoState.discountsLive || promoState.isPreview)
  );

  // Step 1: Map each item to its matching promo group (if promo enabled)
  const itemGroups: Array<PromoGroupData | null> = safeItems.map((item) =>
    isPromoEnabled ? findPromoGroup(item.productType, promoState) : null
  );

  const groupObjMap = new Map<string, PromoGroupData>();

  for (let i = 0; i < safeItems.length; i++) {
    const group = itemGroups[i];
    if (!group) continue;
    const qty = Math.max(0, Math.floor(safeItems[i].quantity || 0));
    if (qty > 0 && !groupObjMap.has(group.id)) {
      groupObjMap.set(group.id, group);
    }
  }

  // Step 2: Calculate each line item using totalCartCount for both normal and promo tiers
  let subtotalOriginalCents = 0;
  let totalFinalCents = 0;

  const calculatedLines: CalculatedCartLine[] = safeItems.map((item, idx) => {
    const qty = Math.max(0, Math.floor(item.quantity || 0));
    const nonPromoUnitCents = computeExistingNonPromoUnitPriceCents(item, paymentMethod, totalCartCount);

    let finalUnitCents = nonPromoUnitCents;
    let appliedGroupId: string | null = null;
    let appliedGroupName: string | null = null;
    let appliedTier: 3 | 6 | null = null;

    const group = itemGroups[idx];
    if (isPromoEnabled && group && qty > 0) {
      const { priceCents: promoUnitCents, tier } = resolveGroupPromoPriceCents(
        group,
        totalCartCount,
        paymentMethod
      );

      // Non-accumulation rule: final price is the LOWER of non-promo price and promo price
      if (promoUnitCents !== null && promoUnitCents > 0 && promoUnitCents < nonPromoUnitCents) {
        finalUnitCents = promoUnitCents;
        appliedGroupId = group.id;
        appliedGroupName = group.name;
        appliedTier = tier;
      }
    }

    const originalSubtotalCents = nonPromoUnitCents * qty;
    const finalSubtotalCents = finalUnitCents * qty;
    const lineSavingsCents = Math.max(0, originalSubtotalCents - finalSubtotalCents);

    subtotalOriginalCents += originalSubtotalCents;
    totalFinalCents += finalSubtotalCents;

    return {
      variantId: item.variantId,
      productId: item.productId,
      quantity: qty,
      originalUnitPrice: fromCents(nonPromoUnitCents),
      finalUnitPrice: fromCents(finalUnitCents),
      originalSubtotal: fromCents(originalSubtotalCents),
      finalSubtotal: fromCents(finalSubtotalCents),
      promoGroupId: appliedGroupId,
      promoGroupName: appliedGroupName,
      promoTier: appliedTier,
      savings: fromCents(lineSavingsCents),
      hasPromo: appliedTier !== null && lineSavingsCents > 0,
    };
  });

  // Step 3: Build group summaries based on totalCartCount
  const groupSummaries: PromoGroupCartSummary[] = [];
  if (isPromoEnabled && totalCartCount > 0) {
    const orderedGroups = Array.from(groupObjMap.values()).sort((a, b) => a.sortOrder - b.sortOrder);
    for (const group of orderedGroups) {
      const { price3, price6 } = getGroupTierPrices(group, paymentMethod);
      const hasPrice3 = price3 !== null && price3 > 0;
      const hasPrice6 = price6 !== null && price6 > 0;

      // Skip groups with no configured prices for the current payment method
      if (!hasPrice3 && !hasPrice6) continue;

      const { priceCents, tier: activeTier } = resolveGroupPromoPriceCents(
        group,
        totalCartCount,
        paymentMethod
      );

      let nextTier: 3 | 6 | null = null;
      let remainingForNextTier = 0;
      let nextTierPrice: number | null = null;

      if (totalCartCount < 3 && hasPrice3) {
        nextTier = 3;
        remainingForNextTier = 3 - totalCartCount;
        nextTierPrice = price3;
      } else if (totalCartCount < 6 && hasPrice6) {
        nextTier = 6;
        remainingForNextTier = 6 - totalCartCount;
        nextTierPrice = price6;
      }

      groupSummaries.push({
        groupId: group.id,
        groupName: group.name,
        totalQuantity: totalCartCount,
        activeTier,
        nextTier,
        remainingForNextTier,
        nextTierPrice,
        currentTierPrice: priceCents !== null ? fromCents(priceCents) : null,
        hasPrice3,
        hasPrice6,
      });
    }
  }

  const rawTotal = fromCents(totalFinalCents);
  const roundedTotal = roundUpUsdTotal(rawTotal);
  const hasAnyPromo = calculatedLines.some((line) => line.hasPromo);
  // Matches HEAD line 605 criterion: savings = max(0, subtotalOriginal - totalRounded), only if any line had promo
  const effectiveSavings = hasAnyPromo
    ? Math.max(0, fromCents(subtotalOriginalCents - toCents(roundedTotal)))
    : 0;

  return {
    items: calculatedLines,
    subtotalOriginal: fromCents(subtotalOriginalCents),
    totalSavings: effectiveSavings,
    total: roundedTotal,
    groupSummaries,
  };
}
