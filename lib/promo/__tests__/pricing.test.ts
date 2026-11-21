import { describe, it, expect } from "vitest";
import { calculateCart, findPromoGroup, normalizeProductType } from "../pricing";
import { evaluatePromoWindow } from "../schedule";
import { DEFAULT_INACTIVE_PROMO_STATE, type PromoState } from "../types";

const ACTIVE_PROMO: PromoState = {
  bannerVisible: true,
  discountsLive: true,
  discountsActive: true,
  applyToWeb: true,
  isPreview: false,
  campaignName: "Black Friday",
  themePreset: "black_friday",
  badgeText: "BLACK FRIDAY",
  bannerTitle: "Black Friday",
  bannerSubtitle: "Hasta 40% menos",
  bannerCtaText: "Ver ofertas",
  startsAt: null,
  endsAt: null,
  groups: [
    {
      id: "grp-franelas",
      name: "Franelas",
      sortOrder: 0,
      normalizedTypes: ["damas", "caballero"],
      price3Divisa: 5.0,
      price6Divisa: 4.0,
      price3Bcv: 6.5,
      price6Bcv: 5.5,
    },
    {
      id: "grp-pantalones",
      name: "Pantalones",
      sortOrder: 1,
      normalizedTypes: ["pantalones", "shorts"],
      price3Divisa: 12.0,
      price6Divisa: null, // sin precio 6+
      price3Bcv: 15.0,
      price6Bcv: null,
    },
  ],
};

function makeItem(overrides: Partial<Parameters<typeof calculateCart>[0][number]> = {}) {
  return {
    variantId: "v1",
    productId: "p1",
    productType: "Damas",
    quantity: 1,
    priceBcv: 10.0,
    priceDivisa: 8.0,
    priceBundleBcv: 8.5,
    priceBundleDivisa: 7.0,
    priceMayorBcv: 7.0,
    priceMayorDivisa: 6.0,
    ...overrides,
  };
}

describe("lib/promo/pricing.ts", () => {
  it("normalizes product.type with spaces and different casing", () => {
    expect(normalizeProductType("  DaMaS  ")).toBe("damas");
    const group = findPromoGroup("   CABALLERO ", ACTIVE_PROMO);
    expect(group?.id).toBe("grp-franelas");
  });

  it("charges normal price for 2 pieces (below tier 3)", () => {
    const result = calculateCart([makeItem({ quantity: 2 })], ACTIVE_PROMO, "divisa");
    expect(result.items[0].originalUnitPrice).toBe(8.0);
    expect(result.items[0].finalUnitPrice).toBe(8.0);
    expect(result.items[0].promoTier).toBeNull();
    expect(result.items[0].promoGroupName).toBeNull();
    expect(result.items[0].savings).toBe(0);
    expect(result.total).toBe(16.0);
    expect(result.totalSavings).toBe(0);
  });

  it("applies 3+ tier for 3 pieces mixing different products/types in the same group", () => {
    const items = [
      makeItem({ variantId: "v1", productType: "Damas", quantity: 2 }),
      makeItem({ variantId: "v2", productType: "  caballero  ", quantity: 1 }),
    ];
    const result = calculateCart(items, ACTIVE_PROMO, "divisa");
    expect(result.items[0].promoTier).toBe(3);
    expect(result.items[0].promoGroupName).toBe("Franelas");
    expect(result.items[0].originalUnitPrice).toBe(7.0); // existing bundle divisa (totalCartCount=3)
    expect(result.items[0].finalUnitPrice).toBe(5.0);
    expect(result.items[0].savings).toBe(4.0);

    expect(result.items[1].promoTier).toBe(3);
    expect(result.items[1].finalUnitPrice).toBe(5.0);
    expect(result.items[1].savings).toBe(2.0);

    expect(result.subtotalOriginal).toBe(21.0);
    expect(result.totalSavings).toBe(6.0);
    expect(result.total).toBe(15.0);
  });

  it("applies 3+ tier for 5 pieces", () => {
    const result = calculateCart([makeItem({ quantity: 5 })], ACTIVE_PROMO, "divisa");
    expect(result.items[0].promoTier).toBe(3);
    expect(result.items[0].finalUnitPrice).toBe(5.0);
    expect(result.subtotalOriginal).toBe(35.0);
    expect(result.totalSavings).toBe(10.0);
    expect(result.total).toBe(25.0);
  });

  it("applies 6+ tier for 6 pieces", () => {
    const result = calculateCart([makeItem({ quantity: 6 })], ACTIVE_PROMO, "divisa");
    expect(result.items[0].promoTier).toBe(6);
    expect(result.items[0].originalUnitPrice).toBe(6.0); // existing mayor divisa
    expect(result.items[0].finalUnitPrice).toBe(4.0);
    expect(result.items[0].savings).toBe(12.0);
    expect(result.total).toBe(24.0);
  });

  it("applies 6+ tier for 7 pieces", () => {
    const result = calculateCart([makeItem({ quantity: 7 })], ACTIVE_PROMO, "divisa");
    expect(result.items[0].promoTier).toBe(6);
    expect(result.items[0].finalUnitPrice).toBe(4.0);
    expect(result.subtotalOriginal).toBe(42.0);
    expect(result.totalSavings).toBe(14.0);
    expect(result.total).toBe(28.0);
  });

  it("decides tier using TOTAL cart pieces when mixing two different promo groups", () => {
    const items = [
      makeItem({ variantId: "v1", productType: "Damas", quantity: 3 }),
      makeItem({
        variantId: "v2",
        productType: "Pantalones",
        quantity: 2,
        priceBcv: 22,
        priceDivisa: 18,
        priceBundleBcv: 20,
        priceBundleDivisa: 16,
        priceMayorBcv: 18,
        priceMayorDivisa: 15,
      }),
    ];
    const result = calculateCart(items, ACTIVE_PROMO, "divisa");
    // Total cart count = 5 (3-5 paquete tier) -> BOTH groups unlock tier 3+
    expect(result.items[0].promoTier).toBe(3);
    expect(result.items[0].finalUnitPrice).toBe(5.0);

    expect(result.items[1].promoTier).toBe(3);
    expect(result.items[1].promoGroupName).toBe("Pantalones");
    expect(result.items[1].originalUnitPrice).toBe(16.0);
    expect(result.items[1].finalUnitPrice).toBe(12.0);
    expect(result.items[1].savings).toBe(8.0);
  });

  it("applies paquete tier to ALL 3 items when mixing 1 non-promo + 2 promo items (total = 3)", () => {
    const items = [
      makeItem({
        variantId: "v-normal",
        productType: "Accesorios", // sin oferta
        quantity: 1,
        priceBcv: 14,
        priceDivisa: 12,
        priceBundleBcv: 12,
        priceBundleDivisa: 10,
        priceMayorBcv: 10,
        priceMayorDivisa: 8,
      }),
      makeItem({
        variantId: "v-promo",
        productType: "Damas", // en oferta (Franelas: 3+ = $5 divisa)
        quantity: 2,
        priceBcv: 10,
        priceDivisa: 8,
        priceBundleBcv: 8.5,
        priceBundleDivisa: 7,
        priceMayorBcv: 7,
        priceMayorDivisa: 6,
      }),
    ];

    const result = calculateCart(items, ACTIVE_PROMO, "divisa");

    // 1 producto sin oferta -> tramo paquete normal ($10), sin promo
    expect(result.items[0].originalUnitPrice).toBe(10.0);
    expect(result.items[0].finalUnitPrice).toBe(10.0);
    expect(result.items[0].promoTier).toBeNull();
    expect(result.items[0].promoGroupName).toBeNull();
    expect(result.items[0].hasPromo).toBe(false);
    expect(result.items[0].savings).toBe(0);

    // 2 productos en oferta -> tramo paquete de la promo ($5 vs $7 paquete normal)
    expect(result.items[1].originalUnitPrice).toBe(7.0);
    expect(result.items[1].finalUnitPrice).toBe(5.0);
    expect(result.items[1].promoTier).toBe(3);
    expect(result.items[1].promoGroupName).toBe("Franelas");
    expect(result.items[1].hasPromo).toBe(true);
    expect(result.items[1].savings).toBe(4.0);

    expect(result.subtotalOriginal).toBe(24.0); // 10 + 7*2
    expect(result.total).toBe(20); // 10 + 5*2
    expect(result.totalSavings).toBe(4.0);
  });

  it("applies mayor tier to ALL 6 items when mixing 2 non-promo + 4 promo items (total = 6)", () => {
    const items = [
      makeItem({
        variantId: "v-normal",
        productType: "Accesorios", // sin oferta
        quantity: 2,
        priceDivisa: 12,
        priceBundleDivisa: 10,
        priceMayorDivisa: 8,
      }),
      makeItem({
        variantId: "v-promo",
        productType: "Damas", // en oferta (Franelas: 6+ = $4 divisa)
        quantity: 4,
        priceDivisa: 8,
        priceBundleDivisa: 7,
        priceMayorDivisa: 6,
      }),
    ];

    const result = calculateCart(items, ACTIVE_PROMO, "divisa");

    // Sin oferta -> precio mayor normal ($8)
    expect(result.items[0].finalUnitPrice).toBe(8.0);
    expect(result.items[0].promoTier).toBeNull();
    expect(result.items[0].hasPromo).toBe(false);

    // Con oferta -> precio mayor promo ($4)
    expect(result.items[1].originalUnitPrice).toBe(6.0);
    expect(result.items[1].finalUnitPrice).toBe(4.0);
    expect(result.items[1].promoTier).toBe(6);
    expect(result.items[1].hasPromo).toBe(true);

    expect(result.total).toBe(32); // 8*2 + 4*4
    expect(result.totalSavings).toBe(8.0); // (6 - 4) * 4
  });

  it("does not apply promo to a product without a matching group", () => {
    const result = calculateCart(
      [makeItem({ productType: "Accesorios", quantity: 6 })],
      ACTIVE_PROMO,
      "divisa"
    );
    expect(result.items[0].promoTier).toBeNull();
    expect(result.items[0].promoGroupName).toBeNull();
    expect(result.items[0].finalUnitPrice).toBe(6.0);
    expect(result.totalSavings).toBe(0);
  });

  it("keeps existing wholesale price when it is lower than promo price (no stacking)", () => {
    const result = calculateCart(
      [
        makeItem({
          quantity: 6,
          priceDivisa: 8.0,
          priceMayorDivisa: 3.5, // cheaper than promo 6+ ($4.00)
        }),
      ],
      ACTIVE_PROMO,
      "divisa"
    );
    expect(result.items[0].originalUnitPrice).toBe(3.5);
    expect(result.items[0].finalUnitPrice).toBe(3.5);
    expect(result.items[0].promoTier).toBeNull();
    expect(result.items[0].promoGroupName).toBeNull();
    expect(result.items[0].savings).toBe(0);
    expect(result.total).toBe(21.0);
  });

  it("switches cleanly between Divisa and BCV pricing", () => {
    const items = [makeItem({ quantity: 6 })];
    const divisaResult = calculateCart(items, ACTIVE_PROMO, "divisa");
    const bcvResult = calculateCart(items, ACTIVE_PROMO, "bcv");

    expect(divisaResult.items[0].finalUnitPrice).toBe(4.0);
    expect(divisaResult.total).toBe(24.0);

    expect(bcvResult.items[0].originalUnitPrice).toBe(7.0); // existing mayor BCV
    expect(bcvResult.items[0].finalUnitPrice).toBe(5.5); // promo 6+ BCV
    expect(bcvResult.total).toBe(33.0);
    expect(bcvResult.totalSavings).toBe(9.0);
  });

  it("returns regular prices untouched when promo is turned off", () => {
    const result = calculateCart(
      [makeItem({ quantity: 6 })],
      DEFAULT_INACTIVE_PROMO_STATE,
      "divisa"
    );
    expect(result.items[0].promoTier).toBeNull();
    expect(result.items[0].promoGroupName).toBeNull();
    expect(result.items[0].originalUnitPrice).toBe(6.0);
    expect(result.items[0].finalUnitPrice).toBe(6.0);
    expect(result.totalSavings).toBe(0);
    expect(result.total).toBe(36.0);
  });

  it("falls back to 3+ price when group has 6+ pieces but no price6 configured", () => {
    const result = calculateCart(
      [
        makeItem({
          productType: "Pantalones",
          quantity: 6,
          priceDivisa: 20,
          priceBundleDivisa: 18,
          priceMayorDivisa: 15,
        }),
      ],
      ACTIVE_PROMO,
      "divisa"
    );
    expect(result.items[0].promoTier).toBe(3);
    expect(result.items[0].promoGroupName).toBe("Pantalones");
    expect(result.items[0].finalUnitPrice).toBe(12.0);
    expect(result.total).toBe(72.0);
    expect(result.totalSavings).toBe(18.0);
  });

  it("picks the group with lowest sortOrder if a type matches multiple groups", () => {
    const multiGroupPromo: PromoState = {
      ...ACTIVE_PROMO,
      groups: [
        {
          id: "g-second",
          name: "Segundo",
          sortOrder: 10,
          normalizedTypes: ["damas"],
          price3Divisa: 3.0,
          price6Divisa: 2.0,
          price3Bcv: 4.0,
          price6Bcv: 3.0,
        },
        {
          id: "g-first",
          name: "Primero",
          sortOrder: 1,
          normalizedTypes: ["damas"],
          price3Divisa: 5.0,
          price6Divisa: 4.0,
          price3Bcv: 6.0,
          price6Bcv: 5.0,
        },
      ],
    };

    const result = calculateCart([makeItem({ quantity: 3 })], multiGroupPromo, "divisa");
    expect(result.items[0].promoGroupName).toBe("Primero");
    expect(result.items[0].finalUnitPrice).toBe(5.0);
  });

  it("avoids floating point drift with decimal prices like 4.99 * 3 and rounds total UP to whole dollar", () => {
    const decimalPromo: PromoState = {
      ...ACTIVE_PROMO,
      groups: [
        {
          id: "g-dec",
          name: "Decimales",
          sortOrder: 0,
          normalizedTypes: ["damas"],
          price3Divisa: 4.99,
          price6Divisa: 3.33,
          price3Bcv: null,
          price6Bcv: null,
        },
      ],
    };

    const result = calculateCart(
      [makeItem({ quantity: 3, priceDivisa: 7.1, priceBundleDivisa: 7.1 })],
      decimalPromo,
      "divisa"
    );
    // Line subtotal stays 2-decimal exact (4.99 * 3 = 14.97)
    expect(result.items[0].finalSubtotal).toBe(14.97);
    expect(result.subtotalOriginal).toBe(21.3);
    // Total rounds UP to whole USD (14.97 -> 15)
    expect(result.total).toBe(15);
    expect(Number.isInteger(result.total)).toBe(true);
    // Savings = max(0, subtotalOriginal - roundedTotal) = 21.30 - 15.00 = 6.30
    expect(result.totalSavings).toBe(6.3);
  });

  it("never produces negative savings even when Math.ceil absorbs a small promo discount", () => {
    const tinyDiscountPromo: PromoState = {
      ...ACTIVE_PROMO,
      groups: [
        {
          id: "g-tiny",
          name: "Tiny",
          sortOrder: 0,
          normalizedTypes: ["damas"],
          price3Divisa: 3.05, // 3 * 3.05 = 9.15 -> ceil = 10
          price6Divisa: null,
          price3Bcv: null,
          price6Bcv: null,
        },
      ],
    };

    const result = calculateCart(
      [makeItem({ quantity: 3, priceDivisa: 3.1, priceBundleDivisa: 3.1 })], // original = 9.30
      tinyDiscountPromo,
      "divisa"
    );
    expect(result.subtotalOriginal).toBe(9.3);
    expect(result.total).toBe(10);
    expect(Number.isInteger(result.total)).toBe(true);
    expect(result.totalSavings).toBe(0);
    expect(result.totalSavings).toBeGreaterThanOrEqual(0);
  });

  it("charges normal prices (no promo, no savings) when applyToWeb is false even if discountsActive is true, while banner stays visible", () => {
    const windowState = evaluatePromoWindow({
      bannerActive: true,
      discountsActive: true,
      applyToWeb: false,
      startsAt: null,
      endsAt: null,
    });

    expect(windowState.bannerVisible).toBe(true);
    expect(windowState.discountsLive).toBe(false);

    const promoDisabledForWeb: PromoState = {
      ...ACTIVE_PROMO,
      bannerVisible: windowState.bannerVisible,
      discountsLive: windowState.discountsLive,
      discountsActive: true,
      applyToWeb: false,
    };

    const result = calculateCart([makeItem({ quantity: 6 })], promoDisabledForWeb, "divisa");

    expect(result.items[0].originalUnitPrice).toBe(6.0); // normal mayor divisa
    expect(result.items[0].finalUnitPrice).toBe(6.0);
    expect(result.items[0].promoTier).toBeNull();
    expect(result.items[0].promoGroupName).toBeNull();
    expect(result.items[0].hasPromo).toBe(false);
    expect(result.items[0].savings).toBe(0);
    expect(result.total).toBe(36);
    expect(result.totalSavings).toBe(0);
    expect(result.groupSummaries).toHaveLength(0);
  });
});
