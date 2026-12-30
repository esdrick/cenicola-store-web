"use client";

import { usePathname } from "next/navigation";
import type { StorePauseState } from "@/lib/store-pause/types";

/**
 * Slim 1-line light editorial strip shown on inner pages (replaces PromoAnnouncementBar).
 * Uses crisp off-white contrast so it never stacks black-on-black against the shipping ticker bar.
 * On Home (/), the pause notice is integrated directly into the main Hero section.
 */
export function StorePauseAnnouncementBar({
  pauseState,
}: {
  pauseState: StorePauseState;
}) {
  const pathname = usePathname();

  if (!pauseState.isEffectivelyPaused || pathname === "/") return null;

  return (
    <div
      role="status"
      aria-label="Aviso de compras pausadas"
      className="w-full bg-neutral-100 text-black border-b border-neutral-200 px-3 sm:px-6 py-2 font-sans"
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 text-center">
        <span className="inline-flex items-center gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] text-black">
          <span className="w-1.5 h-1.5 bg-black inline-block shrink-0" />
          {pauseState.title}
        </span>

        {pauseState.periodLabel && (
          <>
            <span className="text-neutral-400">·</span>
            <span className="text-[10px] sm:text-[11px] uppercase tracking-[0.15em] text-neutral-700 font-medium">
              {pauseState.periodLabel}
            </span>
          </>
        )}

        <span className="text-neutral-400 hidden sm:inline">·</span>
        <span className="text-[10px] uppercase tracking-[0.16em] text-neutral-500 hidden sm:inline">
          SOLO CONSULTA DE CATÁLOGO
        </span>
      </div>
    </div>
  );
}
