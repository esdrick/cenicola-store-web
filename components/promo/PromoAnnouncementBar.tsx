"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight } from "lucide-react";
import type { PromoState } from "@/lib/promo/types";
import PromoCountdown from "./PromoCountdown";

type PromoAnnouncementBarProps = {
  promoState: PromoState;
};

export default function PromoAnnouncementBar({ promoState }: PromoAnnouncementBarProps) {
  const pathname = usePathname();

  // On Home (/), only PromoHeroBlock is shown (avoid duplicate banner + hero)
  if (!promoState.bannerVisible || pathname === "/") return null;

  const isOnOfertasPage = pathname === "/ofertas" || pathname.startsWith("/ofertas/");

  const title = promoState.bannerTitle || promoState.campaignName;
  if (!title) return null;

  const ctaLabel = promoState.bannerCtaText || "Ver ofertas";
  const hasCountdown = Boolean(
    (!promoState.discountsLive && promoState.startsAt) ||
      (promoState.discountsLive && promoState.endsAt)
  );

  return (
    <div
      role="region"
      aria-label="Anuncio promocional"
      className="w-full h-[52px] sm:h-[44px] flex items-center justify-center px-3 sm:px-6 overflow-hidden"
      style={{
        backgroundColor: "var(--promo-bg)",
        color: "var(--promo-fg)",
        borderBottom: "2px solid var(--promo-border)",
      }}
    >
      <div className="max-w-7xl w-full mx-auto flex items-center justify-between sm:justify-center gap-2 sm:gap-4 min-w-0">
        <div className="flex-1 sm:flex-initial flex flex-col sm:flex-row sm:items-center justify-center gap-0.5 sm:gap-3 min-w-0 overflow-hidden">
          <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider truncate block min-w-0">
            {title}
          </span>

          {hasCountdown && (
            <div className="min-w-0 overflow-hidden shrink-0">
              <PromoCountdown
                startsAt={promoState.startsAt}
                endsAt={promoState.endsAt}
                discountsLive={promoState.discountsLive}
                compact
              />
            </div>
          )}
        </div>

        {!isOnOfertasPage && (
          <Link
            href="/ofertas"
            className="shrink-0 inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-widest transition-opacity hover:opacity-90 rounded-xs max-w-[130px] sm:max-w-none"
            style={{
              backgroundColor: "var(--promo-accent)",
              color: "var(--promo-accent-fg)",
            }}
          >
            <span className="truncate">{ctaLabel}</span>
            <ArrowRight className="w-3 h-3 shrink-0" />
          </Link>
        )}
      </div>
    </div>
  );
}
