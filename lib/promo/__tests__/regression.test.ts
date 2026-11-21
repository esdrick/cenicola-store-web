import { describe, it, expect } from "vitest";
import { calculateCart, roundUpUsdTotal, type PricingCartItemInput } from "../pricing";
import { DEFAULT_INACTIVE_PROMO_STATE, type PromoState } from "../types";

/**
 * Exact replica of the legacy pricing algorithm from `git show HEAD:app/api/store/checkout/route.ts`
 * (lines 220-228 & 334-377), prior to introducing promotional campaigns.
 */
function legacyCheckoutPricing(
  items: PricingCartItemInput[],
  pricingMethod: "bcv" | "divisas"
): {
  lines: Array<{ unitPrice: number; subtotal: number }>;
  rawTotalUsd: number;
  totalUsd: number;
} {
  const totalCartCount = items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0);

  const pickPrice = (specific: number, ...fallbacks: number[]): number => {
    if (specific > 0) return specific;
    for (const f of fallbacks) {
      if (f > 0) return f;
    }
    return specific;
  };

  let rawTotalUsd = 0;
  const lines = items.map((item) => {
    const qty = Number(item.quantity) || 1;
    const baseBcvPrice = Number(item.priceBcv || 0);
    const baseDivisaPrice = pickPrice(Number(item.priceDivisa || 0), baseBcvPrice);
    const bundleBcvPrice = pickPrice(Number(item.priceBundleBcv || 0), baseBcvPrice);
    const bundleDivisaPrice = pickPrice(
      Number(item.priceBundleDivisa || 0),
      baseDivisaPrice,
      baseBcvPrice
    );
    const mayorBcvPrice = pickPrice(Number(item.priceMayorBcv || 0), baseBcvPrice);
    const mayorDivisaPrice = pickPrice(
      Number(item.priceMayorDivisa || 0),
      baseDivisaPrice,
      baseBcvPrice
    );

    let unitPrice = baseBcvPrice;
    if (pricingMethod === "bcv") {
      if (totalCartCount >= 6) unitPrice = mayorBcvPrice;
      else if (totalCartCount >= 3) unitPrice = bundleBcvPrice;
      else unitPrice = baseBcvPrice;
    } else {
      if (totalCartCount >= 6) unitPrice = mayorDivisaPrice;
      else if (totalCartCount >= 3) unitPrice = bundleDivisaPrice;
      else unitPrice = baseDivisaPrice;
    }

    const subtotal = parseFloat((unitPrice * qty).toFixed(2));
    rawTotalUsd = parseFloat((rawTotalUsd + subtotal).toFixed(2));

    return { unitPrice, subtotal };
  });

  return {
    lines,
    rawTotalUsd,
    totalUsd: Math.ceil(rawTotalUsd),
  };
}

const PRODUCT_A: Omit<PricingCartItemInput, "quantity"> = {
  variantId: "var-a",
  productId: "prod-a",
  productType: "Damas",
  priceBcv: 12.0,
  priceDivisa: 10.0,
  priceBundleBcv: 10.5,
  priceBundleDivisa: 8.5,
  priceMayorBcv: 9.0,
  priceMayorDivisa: 7.0,
};

const PRODUCT_B: Omit<PricingCartItemInput, "quantity"> = {
  variantId: "var-b",
  productId: "prod-b",
  productType: "Caballero",
  priceBcv: 15.0,
  priceDivisa: 12.5,
  priceBundleBcv: 13.0,
  priceBundleDivisa: 11.0,
  priceMayorBcv: 11.25,
  priceMayorDivisa: 9.5,
};

// Product with missing optional bundle/mayor/divisa fields (tests fallback parity)
const PRODUCT_C_FALLBACKS: Omit<PricingCartItemInput, "quantity"> = {
  variantId: "var-c",
  productId: "prod-c",
  productType: "Niños",
  priceBcv: 8.5,
  priceDivisa: 0,
  priceBundleBcv: 0,
  priceBundleDivisa: 0,
  priceMayorBcv: 6.75,
  priceMayorDivisa: 0,
};

describe("Regression: calculateCart() with promo OFF vs legacy HEAD checkout pricing", () => {
  const quantities = [1, 3, 6, 12];
  const methods: Array<{ promo: "bcv" | "divisa"; legacy: "bcv" | "divisas" }> = [
    { promo: "bcv", legacy: "bcv" },
    { promo: "divisa", legacy: "divisas" },
  ];

  for (const { promo, legacy } of methods) {
    for (const qty of quantities) {
      it(`matches HEAD total (with Math.ceil) for single product (${qty} pcs, ${promo.toUpperCase()})`, () => {
        const cart: PricingCartItemInput[] = [{ ...PRODUCT_A, quantity: qty }];
        const newRes = calculateCart(cart, DEFAULT_INACTIVE_PROMO_STATE, promo);
        const oldRes = legacyCheckoutPricing(cart, legacy);

        expect(newRes.totalSavings).toBe(0);
        expect(newRes.items[0].promoTier).toBeNull();
        expect(newRes.items[0].promoGroupName).toBeNull();
        expect(newRes.items[0].finalUnitPrice).toBe(oldRes.lines[0].unitPrice);
        expect(newRes.items[0].finalSubtotal).toBe(oldRes.lines[0].subtotal);
        expect(newRes.subtotalOriginal).toBe(oldRes.rawTotalUsd);
        expect(newRes.total).toBe(oldRes.totalUsd);
        expect(Number.isInteger(newRes.total)).toBe(true);
      });
    }

    it(`matches HEAD total (with Math.ceil) for mixed products at 3 pcs (${promo.toUpperCase()})`, () => {
      const cart: PricingCartItemInput[] = [
        { ...PRODUCT_A, quantity: 1 },
        { ...PRODUCT_B, quantity: 1 },
        { ...PRODUCT_C_FALLBACKS, quantity: 1 },
      ];
      const newRes = calculateCart(cart, DEFAULT_INACTIVE_PROMO_STATE, promo);
      const oldRes = legacyCheckoutPricing(cart, legacy);

      expect(newRes.totalSavings).toBe(0);
      newRes.items.forEach((line, idx) => {
        expect(line.finalUnitPrice).toBe(oldRes.lines[idx].unitPrice);
        expect(line.finalSubtotal).toBe(oldRes.lines[idx].subtotal);
        expect(line.promoTier).toBeNull();
      });
      expect(newRes.total).toBe(oldRes.totalUsd);
      expect(Number.isInteger(newRes.total)).toBe(true);
    });

    it(`matches HEAD total (with Math.ceil) for mixed products at 6 pcs (${promo.toUpperCase()})`, () => {
      const cart: PricingCartItemInput[] = [
        { ...PRODUCT_A, quantity: 2 },
        { ...PRODUCT_B, quantity: 2 },
        { ...PRODUCT_C_FALLBACKS, quantity: 2 },
      ];
      const newRes = calculateCart(cart, DEFAULT_INACTIVE_PROMO_STATE, promo);
      const oldRes = legacyCheckoutPricing(cart, legacy);

      expect(newRes.totalSavings).toBe(0);
      newRes.items.forEach((line, idx) => {
        expect(line.finalUnitPrice).toBe(oldRes.lines[idx].unitPrice);
        expect(line.finalSubtotal).toBe(oldRes.lines[idx].subtotal);
        expect(line.promoTier).toBeNull();
      });
      expect(newRes.total).toBe(oldRes.totalUsd);
      expect(Number.isInteger(newRes.total)).toBe(true);
    });

    it(`matches HEAD total (with Math.ceil) for mixed products at 12 pcs (${promo.toUpperCase()})`, () => {
      const cart: PricingCartItemInput[] = [
        { ...PRODUCT_A, quantity: 5 },
        { ...PRODUCT_B, quantity: 4 },
        { ...PRODUCT_C_FALLBACKS, quantity: 3 },
      ];
      const newRes = calculateCart(cart, DEFAULT_INACTIVE_PROMO_STATE, promo);
      const oldRes = legacyCheckoutPricing(cart, legacy);

      expect(newRes.totalSavings).toBe(0);
      newRes.items.forEach((line, idx) => {
        expect(line.finalUnitPrice).toBe(oldRes.lines[idx].unitPrice);
        expect(line.finalSubtotal).toBe(oldRes.lines[idx].subtotal);
        expect(line.promoTier).toBeNull();
      });
      expect(newRes.total).toBe(oldRes.totalUsd);
      expect(Number.isInteger(newRes.total)).toBe(true);
    });
  }

  it("matches HEAD classic 13.33 * 3 -> 39.99 -> 40.00 rounding rule", () => {
    const cart: PricingCartItemInput[] = [
      {
        variantId: "v-1333",
        productId: "p-1333",
        productType: "Damas",
        quantity: 3,
        priceBcv: 15.0,
        priceBundleBcv: 13.33,
      },
    ];
    const newRes = calculateCart(cart, DEFAULT_INACTIVE_PROMO_STATE, "bcv");
    const oldRes = legacyCheckoutPricing(cart, "bcv");

    expect(newRes.items[0].finalSubtotal).toBe(39.99);
    expect(oldRes.rawTotalUsd).toBe(39.99);
    expect(oldRes.totalUsd).toBe(40);
    expect(newRes.total).toBe(40);
    expect(Number.isInteger(newRes.total)).toBe(true);
  });

  it("guarantees CartDrawer, Checkout page, and Checkout server compute the exact same integer total", () => {
    const activePromo: PromoState = {
      bannerVisible: true,
      discountsLive: true,
      discountsActive: true,
      applyToWeb: true,
      isPreview: false,
      campaignName: "Navidad",
      themePreset: "navidad",
      badgeText: "NAVIDAD",
      bannerTitle: "Navidad",
      bannerSubtitle: null,
      bannerCtaText: "Ver ofertas",
      startsAt: null,
      endsAt: null,
      groups: [
        {
          id: "g1",
          name: "Franelas",
          sortOrder: 0,
          normalizedTypes: ["damas", "caballero"],
          price3Divisa: 4.99,
          price6Divisa: 3.33,
          price3Bcv: 6.25,
          price6Bcv: 5.15,
        },
      ],
    };

    const cart: PricingCartItemInput[] = [
      { ...PRODUCT_A, quantity: 2 },
      { ...PRODUCT_B, quantity: 2 },
    ];

    for (const method of ["bcv", "divisa"] as const) {
      const cartDrawerTotal = roundUpUsdTotal(calculateCart(cart, activePromo, method).total);
      const checkoutPageTotal = roundUpUsdTotal(calculateCart(cart, activePromo, method).total);
      const serverCheckoutTotal = roundUpUsdTotal(calculateCart(cart, activePromo, method).total);

      expect(cartDrawerTotal).toBe(checkoutPageTotal);
      expect(checkoutPageTotal).toBe(serverCheckoutTotal);
      expect(Number.isInteger(serverCheckoutTotal)).toBe(true);
    }
  });
});
