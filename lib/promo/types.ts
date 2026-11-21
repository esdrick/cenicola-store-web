export type PromoThemePreset =
  | "black_friday"
  | "navidad"
  | "san_valentin"
  | "dia_madre"
  | "generico";

export type PromoPaymentMethod = "divisa" | "bcv";

export type PromoGroupData = {
  id: string;
  name: string;
  sortOrder: number;
  normalizedTypes: string[];
  price3Divisa: number | null;
  price6Divisa: number | null;
  price3Bcv: number | null;
  price6Bcv: number | null;
};

export type PromoState = {
  bannerVisible: boolean;
  discountsLive: boolean;
  discountsActive: boolean;
  applyToWeb: boolean;
  isPreview: boolean;
  campaignName: string;
  themePreset: PromoThemePreset;
  badgeText: string;
  bannerTitle: string;
  bannerSubtitle: string | null;
  bannerCtaText: string | null;
  startsAt: string | null;
  endsAt: string | null;
  groups: PromoGroupData[];
};

export const VALID_THEME_PRESETS: readonly PromoThemePreset[] = [
  "black_friday",
  "navidad",
  "san_valentin",
  "dia_madre",
  "generico",
] as const;

export const DEFAULT_INACTIVE_PROMO_STATE: PromoState = {
  bannerVisible: false,
  discountsLive: false,
  discountsActive: false,
  applyToWeb: true,
  isPreview: false,
  campaignName: "",
  themePreset: "generico",
  badgeText: "Oferta",
  bannerTitle: "",
  bannerSubtitle: null,
  bannerCtaText: null,
  startsAt: null,
  endsAt: null,
  groups: [],
};

export function normalizeThemePreset(value: string | null | undefined): PromoThemePreset {
  if (value && (VALID_THEME_PRESETS as readonly string[]).includes(value)) {
    return value as PromoThemePreset;
  }
  return "generico";
}
