import type { CSSProperties } from "react";
import { normalizeThemePreset, type PromoThemePreset } from "./types";

export type PromoThemeVariables = {
  "--promo-bg": string;
  "--promo-fg": string;
  "--promo-accent": string;
  "--promo-accent-text": string;
  "--promo-accent-fg": string;
  "--promo-badge-bg": string;
  "--promo-badge-fg": string;
  "--promo-surface": string;
  "--promo-border": string;
};

export const PROMO_THEMES: Record<PromoThemePreset, PromoThemeVariables> = {
  black_friday: {
    "--promo-bg": "#09090b",
    "--promo-fg": "#fafafa",
    "--promo-accent": "#d4a017",
    "--promo-accent-text": "#8a5a00",
    "--promo-accent-fg": "#09090b",
    "--promo-badge-bg": "#09090b",
    "--promo-badge-fg": "#facc15",
    "--promo-surface": "#fefce8",
    "--promo-border": "#eab308",
  },
  navidad: {
    "--promo-bg": "#7f1d1d",
    "--promo-fg": "#ffffff",
    "--promo-accent": "#15803d",
    "--promo-accent-text": "#166534",
    "--promo-accent-fg": "#ffffff",
    "--promo-badge-bg": "#991b1b",
    "--promo-badge-fg": "#ffffff",
    "--promo-surface": "#f0fdf4",
    "--promo-border": "#86efac",
  },
  san_valentin: {
    "--promo-bg": "#9f1239",
    "--promo-fg": "#ffffff",
    "--promo-accent": "#be123c",
    "--promo-accent-text": "#9f1239",
    "--promo-accent-fg": "#ffffff",
    "--promo-badge-bg": "#be123c",
    "--promo-badge-fg": "#ffffff",
    "--promo-surface": "#fff1f2",
    "--promo-border": "#fda4af",
  },
  dia_madre: {
    "--promo-bg": "#4a1d3e",
    "--promo-fg": "#fdf2f8",
    "--promo-accent": "#9d174d",
    "--promo-accent-text": "#831843",
    "--promo-accent-fg": "#ffffff",
    "--promo-badge-bg": "#fce7f3",
    "--promo-badge-fg": "#831843",
    "--promo-surface": "#fdf2f8",
    "--promo-border": "#f9a8d4",
  },
  generico: {
    "--promo-bg": "#18181b",
    "--promo-fg": "#fafafa",
    "--promo-accent": "#ffffff",
    "--promo-accent-text": "#18181b",
    "--promo-accent-fg": "#09090b",
    "--promo-badge-bg": "#18181b",
    "--promo-badge-fg": "#ffffff",
    "--promo-surface": "#f4f4f5",
    "--promo-border": "#d4d4d8",
  },
};

export function getPromoThemeVariables(preset: string | null | undefined): PromoThemeVariables {
  return PROMO_THEMES[normalizeThemePreset(preset)];
}

export function getPromoThemeStyle(preset: string | null | undefined): CSSProperties {
  return getPromoThemeVariables(preset) as unknown as CSSProperties;
}
