"use client";

import type { PromoState } from "@/lib/promo/types";
import { findPromoGroup, getGroupTierPrices } from "@/lib/promo/pricing";
import { usePromo } from "./PromoContext";
import { useCart } from "@/components/store/CartContext";

type PromoProductTierTableProps = {
  productType: string;
  baseBcvPrice: number;
  baseDivisaPrice: number;
  bundleBcvPrice?: number;
  bundleDivisaPrice?: number;
  mayorBcvPrice?: number;
  mayorDivisaPrice?: number;
  promoState?: PromoState;
};

export default function PromoProductTierTable({
  productType,
  baseBcvPrice,
  baseDivisaPrice,
  bundleBcvPrice,
  bundleDivisaPrice,
  mayorBcvPrice,
  mayorDivisaPrice,
  promoState: propPromoState,
}: PromoProductTierTableProps) {
  const { promoState: ctxPromoState, paymentMethod } = usePromo();
  const { cartCount } = useCart();

  const promoState = propPromoState ?? ctxPromoState;

  if (!promoState.discountsLive) return null;

  const group = findPromoGroup(productType, promoState);
  if (!group) return null;

  const divisaTiers = getGroupTierPrices(group, "divisa");
  const bcvTiers = getGroupTierPrices(group, "bcv");

  if (
    divisaTiers.price3 === null &&
    divisaTiers.price6 === null &&
    bcvTiers.price3 === null &&
    bcvTiers.price6 === null
  ) {
    return null;
  }

  // Tier is decided by TOTAL pieces in the cart (combinable across the entire store)
  const totalCartQty = cartCount;

  const effectiveDivisa1 = baseDivisaPrice > 0 ? baseDivisaPrice : baseBcvPrice;
  const effectiveBcv1 = baseBcvPrice;

  const existingBundleDivisa =
    bundleDivisaPrice && bundleDivisaPrice > 0
      ? Math.min(effectiveDivisa1, bundleDivisaPrice)
      : effectiveDivisa1;
  const existingBundleBcv =
    bundleBcvPrice && bundleBcvPrice > 0
      ? Math.min(effectiveBcv1, bundleBcvPrice)
      : effectiveBcv1;

  const existingMayorDivisa =
    mayorDivisaPrice && mayorDivisaPrice > 0
      ? Math.min(effectiveDivisa1, mayorDivisaPrice)
      : effectiveDivisa1;
  const existingMayorBcv =
    mayorBcvPrice && mayorBcvPrice > 0
      ? Math.min(effectiveBcv1, mayorBcvPrice)
      : effectiveBcv1;

  const tier3Divisa =
    divisaTiers.price3 !== null
      ? Math.min(existingBundleDivisa, divisaTiers.price3)
      : existingBundleDivisa;
  const tier3Bcv =
    bcvTiers.price3 !== null ? Math.min(existingBundleBcv, bcvTiers.price3) : existingBundleBcv;

  const rawTier6Divisa = divisaTiers.price6 ?? divisaTiers.price3;
  const rawTier6Bcv = bcvTiers.price6 ?? bcvTiers.price3;

  const tier6Divisa =
    rawTier6Divisa !== null ? Math.min(existingMayorDivisa, rawTier6Divisa) : existingMayorDivisa;
  const tier6Bcv =
    rawTier6Bcv !== null ? Math.min(existingMayorBcv, rawTier6Bcv) : existingMayorBcv;

  const currentRow: "1-2" | "3-5" | "6+" =
    totalCartQty >= 6 ? "6+" : totalCartQty >= 3 ? "3-5" : "1-2";

  const activeMethodTiers = paymentMethod === "divisa" ? divisaTiers : bcvTiers;
  const activeTier3Price = paymentMethod === "divisa" ? tier3Divisa : tier3Bcv;
  const activeTier6Price = paymentMethod === "divisa" ? tier6Divisa : tier6Bcv;
  const methodLabel = paymentMethod === "divisa" ? "Divisa" : "BCV";

  let dynamicMessage: string | null = null;
  if (totalCartQty === 0) {
    if (activeMethodTiers.price3 !== null) {
      dynamicMessage = `Lleva 3 o más piezas combinables y paga $${activeTier3Price.toFixed(2)} c/u (${methodLabel}).`;
    } else if (activeMethodTiers.price6 !== null) {
      dynamicMessage = `Lleva 6 o más piezas combinables y paga $${activeTier6Price.toFixed(2)} c/u (${methodLabel}).`;
    }
  } else if (totalCartQty < 3) {
    const missing = 3 - totalCartQty;
    if (activeMethodTiers.price3 !== null) {
      dynamicMessage = `Llevas ${totalCartQty} ${totalCartQty === 1 ? "pieza" : "piezas"} en tu cesta · Agrega ${missing} más y pagas $${activeTier3Price.toFixed(2)} c/u (${methodLabel}).`;
    } else if (activeMethodTiers.price6 !== null) {
      const missing6 = 6 - totalCartQty;
      dynamicMessage = `Llevas ${totalCartQty} ${totalCartQty === 1 ? "pieza" : "piezas"} en tu cesta · Agrega ${missing6} más y pagas $${activeTier6Price.toFixed(2)} c/u (${methodLabel}).`;
    }
  } else if (totalCartQty < 6) {
    if (activeMethodTiers.price6 !== null) {
      const missing6 = 6 - totalCartQty;
      dynamicMessage = `Llevas ${totalCartQty} piezas en tu cesta · Agrega ${missing6} más y pagas $${activeTier6Price.toFixed(2)} c/u (${methodLabel}).`;
    } else {
      dynamicMessage = `Llevas ${totalCartQty} piezas en tu cesta · Precio promocional activo ($${activeTier3Price.toFixed(2)} c/u en ${methodLabel}).`;
    }
  } else {
    dynamicMessage = `Llevas ${totalCartQty} piezas en tu cesta · Precio 6+ desbloqueado ($${activeTier6Price.toFixed(2)} c/u en ${methodLabel}).`;
  }

  const rows: Array<{
    key: "1-2" | "3-5" | "6+";
    label: string;
    divisa: number;
    bcv: number;
    isPromoTier: boolean;
  }> = [
    {
      key: "1-2",
      label: "1–2 piezas",
      divisa: effectiveDivisa1,
      bcv: effectiveBcv1,
      isPromoTier: false,
    },
    {
      key: "3-5",
      label: "3–5 piezas",
      divisa: tier3Divisa,
      bcv: tier3Bcv,
      isPromoTier: divisaTiers.price3 !== null || bcvTiers.price3 !== null,
    },
    {
      key: "6+",
      label: "6+ piezas",
      divisa: tier6Divisa,
      bcv: tier6Bcv,
      isPromoTier: rawTier6Divisa !== null || rawTier6Bcv !== null,
    },
  ];

  return (
    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2.5">
      {/* Minimalist inline badge matching store pill style */}
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-block text-[10px] uppercase tracking-wider px-2 py-0.5 font-semibold"
          style={{
            backgroundColor: "var(--promo-badge-bg)",
            color: "var(--promo-badge-fg)",
          }}
        >
          {promoState.badgeText}
        </span>
        <span className="text-[10px] uppercase tracking-widest text-slate-400 font-normal">
          Piezas combinables
        </span>
      </div>

      {/* Minimalist Lefties/Zara price ladder */}
      <div className="border border-slate-200 bg-white">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-[9.5px] uppercase tracking-widest text-slate-400">
              <th className="py-1.5 px-3 font-medium">Cantidad</th>
              <th className="py-1.5 px-3 font-medium text-right">Divisa</th>
              <th className="py-1.5 px-3 font-medium text-right">BCV</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => {
              const isCurrent = row.key === currentRow && totalCartQty > 0;
              return (
                <tr
                  key={row.key}
                  className={isCurrent ? "bg-slate-50" : "bg-white"}
                >
                  <td className="py-2 px-3 text-[11px] text-black font-normal">
                    <div className="flex items-center gap-2">
                      <span className={isCurrent ? "font-semibold" : ""}>{row.label}</span>
                      {isCurrent && (
                        <span className="text-[8.5px] uppercase tracking-widest px-1.5 py-0.5 bg-black text-white font-medium">
                          Actual
                        </span>
                      )}
                    </div>
                  </td>
                  <td
                    className="py-2 px-3 text-right font-mono text-xs"
                    style={
                      row.isPromoTier
                        ? { color: "var(--promo-accent-text)", fontWeight: 600 }
                        : { color: "#09090b" }
                    }
                  >
                    ${row.divisa.toFixed(2)}
                  </td>
                  <td
                    className="py-2 px-3 text-right font-mono text-xs"
                    style={
                      row.isPromoTier
                        ? { color: "var(--promo-accent-text)", fontWeight: 600 }
                        : { color: "#09090b" }
                    }
                  >
                    ${row.bcv.toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Subtle dynamic helper message matching existing detail copy */}
      {dynamicMessage && (
        <p className="text-[10px] text-slate-500 uppercase tracking-wider leading-relaxed font-normal">
          {dynamicMessage}
        </p>
      )}
    </div>
  );
}
