import { describe, it, expect } from "vitest";
import {
  applyStorePauseToPromoState,
  evaluateStorePauseWindow,
  formatStorePausePeriod,
} from "../schedule";
import type { PromoState } from "@/lib/promo/types";

describe("lib/store-pause/schedule.ts", () => {
  const NOW = new Date("2026-12-26T16:00:00.000Z"); // 12:00 VET
  const ONE_DAY_AGO = new Date(NOW.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const ONE_DAY_LATER = new Date(NOW.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const TWO_DAYS_AGO = new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();

  const ACTIVE_PROMO: PromoState = {
    bannerVisible: true,
    discountsLive: true,
    discountsActive: true,
    applyToWeb: true,
    isPreview: false,
    campaignName: "Navidad 2026",
    themePreset: "navidad",
    badgeText: "Navidad",
    bannerTitle: "Especial de Navidad",
    bannerSubtitle: "Precios promocionales",
    bannerCtaText: "Ver ofertas",
    startsAt: ONE_DAY_AGO,
    endsAt: ONE_DAY_LATER,
    groups: [
      {
        id: "g1",
        name: "Franelas",
        sortOrder: 0,
        normalizedTypes: ["franela"],
        price3Divisa: 5,
        price6Divisa: 4,
        price3Bcv: 6,
        price6Bcv: 5,
      },
    ],
  };

  it("returns inactive when isPaused is false", () => {
    const res = evaluateStorePauseWindow(
      { isPaused: false, startsAt: ONE_DAY_AGO, endsAt: ONE_DAY_LATER },
      NOW
    );
    expect(res.status).toBe("inactive");
    expect(res.isEffectivelyPaused).toBe(false);
  });

  it("activates indefinite manual pause when isPaused=true and no dates are set", () => {
    const res = evaluateStorePauseWindow(
      { isPaused: true, startsAt: null, endsAt: null },
      NOW
    );
    expect(res.status).toBe("active");
    expect(res.isEffectivelyPaused).toBe(true);
    expect(res.periodLabel).toBeNull();
  });

  it("stays scheduled (not paused yet) when startsAt is in the future", () => {
    const res = evaluateStorePauseWindow(
      { isPaused: true, startsAt: ONE_DAY_LATER, endsAt: null },
      NOW
    );
    expect(res.status).toBe("scheduled");
    expect(res.isEffectivelyPaused).toBe(false);
  });

  it("is active when inside [startsAt, endsAt)", () => {
    const res = evaluateStorePauseWindow(
      { isPaused: true, startsAt: ONE_DAY_AGO, endsAt: ONE_DAY_LATER },
      NOW
    );
    expect(res.status).toBe("active");
    expect(res.isEffectivelyPaused).toBe(true);
  });

  it("auto-resumes (expired) at exact instant now === endsAt", () => {
    const res = evaluateStorePauseWindow(
      { isPaused: true, startsAt: TWO_DAYS_AGO, endsAt: NOW.toISOString() },
      NOW
    );
    expect(res.status).toBe("expired");
    expect(res.isEffectivelyPaused).toBe(false);
  });

  it("auto-resumes (expired) when endsAt is in the past", () => {
    const res = evaluateStorePauseWindow(
      { isPaused: true, startsAt: TWO_DAYS_AGO, endsAt: ONE_DAY_AGO },
      NOW
    );
    expect(res.status).toBe("expired");
    expect(res.isEffectivelyPaused).toBe(false);
  });

  it("formats editorial Spanish periods in Venezuela timezone", () => {
    expect(
      formatStorePausePeriod("2026-12-24T00:00:00.000-04:00", "2027-01-05T23:59:59.999-04:00")
    ).toBe("Del 24 de diciembre al 5 de enero");

    expect(
      formatStorePausePeriod("2026-08-10T00:00:00.000-04:00", "2026-08-15T23:59:59.999-04:00")
    ).toBe("Del 10 al 15 de agosto");

    expect(
      formatStorePausePeriod("2026-12-25T00:00:00.000-04:00", "2026-12-25T23:59:59.999-04:00")
    ).toBe("El 25 de diciembre");

    expect(formatStorePausePeriod(null, "2027-01-05T23:59:59.999-04:00")).toBe(
      "Hasta el 5 de enero"
    );

    expect(formatStorePausePeriod("2026-12-24T00:00:00.000-04:00", null)).toBe(
      "Desde el 24 de diciembre"
    );

    expect(formatStorePausePeriod(null, null)).toBeNull();
  });

  it("pausa activa + promo activa -> oculta toda la experiencia promocional", () => {
    const activePause = evaluateStorePauseWindow(
      { isPaused: true, startsAt: ONE_DAY_AGO, endsAt: ONE_DAY_LATER },
      NOW
    );
    expect(activePause.isEffectivelyPaused).toBe(true);

    const maskedPromo = applyStorePauseToPromoState(ACTIVE_PROMO, activePause);
    expect(maskedPromo.bannerVisible).toBe(false);
    expect(maskedPromo.discountsLive).toBe(false);
  });

  it("pausa inactiva, programada o expirada + promo activa -> mantiene promo visible", () => {
    const inactivePause = evaluateStorePauseWindow({ isPaused: false }, NOW);
    const scheduledPause = evaluateStorePauseWindow(
      { isPaused: true, startsAt: ONE_DAY_LATER, endsAt: null },
      NOW
    );
    const expiredPause = evaluateStorePauseWindow(
      { isPaused: true, startsAt: TWO_DAYS_AGO, endsAt: ONE_DAY_AGO },
      NOW
    );

    for (const pause of [inactivePause, scheduledPause, expiredPause]) {
      const result = applyStorePauseToPromoState(ACTIVE_PROMO, pause);
      expect(result.bannerVisible).toBe(true);
      expect(result.discountsLive).toBe(true);
    }
  });
});
