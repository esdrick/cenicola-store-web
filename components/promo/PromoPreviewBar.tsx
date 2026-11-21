"use client";

import { useState } from "react";
import { Eye, LogOut } from "lucide-react";
import type { PromoState } from "@/lib/promo/types";

type PromoPreviewBarProps = {
  promoState: PromoState;
};

export default function PromoPreviewBar({ promoState }: PromoPreviewBarProps) {
  const [exiting, setExiting] = useState(false);

  if (!promoState.isPreview) return null;

  const handleExit = async () => {
    setExiting(true);
    try {
      await fetch("/api/promo-preview", { method: "DELETE" });
    } catch {
      // ignore
    } finally {
      window.location.reload();
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-0 inset-x-0 z-[60] bg-amber-400 text-black border-t-2 border-black px-3 sm:px-6 py-2.5 shadow-2xl"
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Eye className="w-4 h-4 shrink-0 stroke-[2.2]" />
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider truncate">
            MODO VISTA PREVIA: los clientes no ven esto
          </p>
        </div>

        <button
          type="button"
          onClick={handleExit}
          disabled={exiting}
          className="shrink-0 inline-flex items-center gap-1.5 bg-black text-white px-3 py-1.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-widest hover:bg-neutral-800 transition-colors disabled:opacity-50 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{exiting ? "Saliendo..." : "Salir"}</span>
        </button>
      </div>
    </div>
  );
}
