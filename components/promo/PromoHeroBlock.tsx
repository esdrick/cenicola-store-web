"use client";

import Link from "next/link";
import { ArrowRight, Tag } from "lucide-react";
import type { PromoState } from "@/lib/promo/types";
import { usePromo } from "./PromoContext";
import PromoCountdown from "./PromoCountdown";

type PromoHeroBlockProps = {
  promoState?: PromoState;
};

export default function PromoHeroBlock({ promoState: propPromoState }: PromoHeroBlockProps) {
  const { promoState: ctxPromoState } = usePromo();
  const promoState = propPromoState ?? ctxPromoState;

  if (!promoState.bannerVisible) return null;

  const title = promoState.bannerTitle || promoState.campaignName;
  if (!title) return null;

  const ctaLabel = promoState.bannerCtaText || "Ver ofertas";

  return (
    <section
      aria-label={`Campaña promocional ${promoState.campaignName || title}`}
      className="w-full border-b border-black/10"
      style={{
        backgroundColor: "var(--promo-bg)",
        color: "var(--promo-fg)",
      }}
    >
      <div className="w-full px-3 sm:px-8 lg:px-12 py-8 sm:py-12">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] rounded-xs"
                style={{
                  backgroundColor: "var(--promo-badge-bg)",
                  color: "var(--promo-badge-fg)",
                  border: "1px solid rgba(255,255,255,0.2)",
                }}
              >
                <Tag className="w-3 h-3" />
                {promoState.badgeText}
              </span>

              <PromoCountdown
                startsAt={promoState.startsAt}
                endsAt={promoState.endsAt}
                discountsLive={promoState.discountsLive}
              />
            </div>

            <h2 className="font-sans text-2xl sm:text-4xl lg:text-5xl font-bold uppercase tracking-tight leading-none">
              {title}
            </h2>

            {promoState.bannerSubtitle && (
              <p className="text-xs sm:text-sm opacity-90 leading-relaxed">
                {promoState.bannerSubtitle}
              </p>
            )}
          </div>

          <div className="shrink-0 self-end lg:self-auto">
            <Link
              href="/ofertas"
              className="inline-flex items-center gap-2 px-6 py-3.5 text-xs font-bold uppercase tracking-widest transition-opacity hover:opacity-90 rounded-xs"
              style={{
                backgroundColor: "var(--promo-accent)",
                color: "var(--promo-accent-fg)",
              }}
            >
              <span>{ctaLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
