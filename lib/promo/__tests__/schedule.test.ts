import { describe, it, expect } from "vitest";
import { evaluatePromoWindow } from "../schedule";

describe("lib/promo/schedule.ts (bannerVisible & discountsLive)", () => {
  const NOW = new Date("2026-11-21T14:00:00.000Z");
  const ONE_HOUR_AGO = new Date(NOW.getTime() - 60 * 60 * 1000).toISOString();
  const ONE_HOUR_LATER = new Date(NOW.getTime() + 60 * 60 * 1000).toISOString();
  const TWO_HOURS_AGO = new Date(NOW.getTime() - 2 * 60 * 60 * 1000).toISOString();

  it("hides banner and discounts when endsAt is in the past", () => {
    const res = evaluatePromoWindow({
      bannerActive: true,
      discountsActive: true,
      startsAt: TWO_HOURS_AGO,
      endsAt: ONE_HOUR_AGO,
      now: NOW,
    });

    expect(res.hasEnded).toBe(true);
    expect(res.bannerVisible).toBe(false);
    expect(res.discountsLive).toBe(false);
  });

  it("hides banner at the exact instant now === endsAt", () => {
    const res = evaluatePromoWindow({
      bannerActive: true,
      discountsActive: true,
      startsAt: TWO_HOURS_AGO,
      endsAt: NOW.toISOString(),
      now: NOW,
    });

    expect(res.hasEnded).toBe(true);
    expect(res.bannerVisible).toBe(false);
    expect(res.discountsLive).toBe(false);
  });

  it("keeps banner visible (Pronto state) when startsAt is in the future and endsAt is null", () => {
    const res = evaluatePromoWindow({
      bannerActive: true,
      discountsActive: true,
      startsAt: ONE_HOUR_LATER,
      endsAt: null,
      now: NOW,
    });

    expect(res.hasEnded).toBe(false);
    expect(res.bannerVisible).toBe(true);
    expect(res.discountsLive).toBe(false);
  });

  it("activates both banner and discounts when inside [startsAt, endsAt)", () => {
    const res = evaluatePromoWindow({
      bannerActive: true,
      discountsActive: true,
      startsAt: ONE_HOUR_AGO,
      endsAt: ONE_HOUR_LATER,
      now: NOW,
    });

    expect(res.hasEnded).toBe(false);
    expect(res.bannerVisible).toBe(true);
    expect(res.discountsLive).toBe(true);
  });

  it("keeps banner visible when only bannerActive=true and no dates are set", () => {
    const res = evaluatePromoWindow({
      bannerActive: true,
      discountsActive: false,
      startsAt: null,
      endsAt: null,
      now: NOW,
    });

    expect(res.bannerVisible).toBe(true);
    expect(res.discountsLive).toBe(false);
  });

  it("forces bannerVisible and discountsLive to true in preview mode even if ended", () => {
    const res = evaluatePromoWindow({
      bannerActive: false,
      discountsActive: false,
      applyToWeb: true,
      startsAt: TWO_HOURS_AGO,
      endsAt: ONE_HOUR_AGO,
      isPreview: true,
      now: NOW,
    });

    expect(res.bannerVisible).toBe(true);
    expect(res.discountsLive).toBe(true);
  });

  it("keeps bannerVisible=true but discountsLive=false when applyToWeb is false and discountsActive is true", () => {
    const res = evaluatePromoWindow({
      bannerActive: true,
      discountsActive: true,
      applyToWeb: false,
      startsAt: ONE_HOUR_AGO,
      endsAt: ONE_HOUR_LATER,
      now: NOW,
    });

    expect(res.hasEnded).toBe(false);
    expect(res.bannerVisible).toBe(true);
    expect(res.discountsLive).toBe(false);
  });

  it("keeps discountsLive=false in preview mode when applyToWeb is false, while banner stays visible", () => {
    const res = evaluatePromoWindow({
      bannerActive: true,
      discountsActive: true,
      applyToWeb: false,
      startsAt: ONE_HOUR_AGO,
      endsAt: ONE_HOUR_LATER,
      isPreview: true,
      now: NOW,
    });

    expect(res.bannerVisible).toBe(true);
    expect(res.discountsLive).toBe(false);
  });
});
