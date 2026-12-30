import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getTasa } from "@/lib/tasa-cambio";
import { getPublicPromoState } from "@/lib/promo/server";
import { getPublicStorePauseState } from "@/lib/store-pause/server";
import OfertasClient, { type OfertasProductItem } from "./OfertasClient";

export const revalidate = 600;

const getCachedOfertasCatalog = unstable_cache(
  async (): Promise<{ products: OfertasProductItem[]; bcvRate: number }> => {
    const tasa = await getTasa().catch(() => null);
    const bcvRate = tasa?.rate ?? 1;

    try {
      const products = await prisma.product.findMany({
        where: {
          is_active: true,
          variants: {
            some: {
              is_active: true,
              stock_online: { gt: 0 },
            },
          },
        },
        select: {
          id: true,
          name: true,
          type: true,
          color: true,
          photos: true,
          variants: {
            where: { is_active: true, stock_online: { gt: 0 } },
            select: {
              id: true,
              size: true,
              stock_online: true,
              price_bcv: true,
              price_divisas: true,
              price_bundle_bcv: true,
              price_bundle_divisas: true,
              price_mayor_bcv: true,
              price_mayor_divisas: true,
            },
            orderBy: { size: "asc" },
          },
        },
        orderBy: { created_at: "desc" },
      });

      // Group sibling colors by normalized product name
      const colorsByNameMap = new Map<string, Array<{ id: string; color: string }>>();
      for (const p of products) {
        if (!p.color) continue;
        const key = p.name.trim().toLowerCase();
        const list = colorsByNameMap.get(key) || [];
        if (!list.some((c) => c.color.toLowerCase() === p.color!.toLowerCase())) {
          list.push({ id: p.id, color: p.color });
        }
        colorsByNameMap.set(key, list);
      }

      // Deduplicate by normalized name; OfertasClient filters by live PromoContext groups
      const seenNames = new Set<string>();
      const formattedProducts: OfertasProductItem[] = [];

      for (const p of products) {
        const nameKey = p.name.trim().toLowerCase();
        if (seenNames.has(nameKey)) continue;
        seenNames.add(nameKey);

        const minPriceUsd = Math.min(...p.variants.map((v) => Number(v.price_bcv)));
        const minPriceDivisasUsd = Math.min(
          ...p.variants.map((v) =>
            Number(v.price_divisas) > 0 ? Number(v.price_divisas) : Number(v.price_bcv)
          )
        );
        const mayorPrices = p.variants
          .map((v) => Number(v.price_mayor_bcv))
          .filter((pm) => pm > 0);
        const minPriceMayorUsd =
          mayorPrices.length > 0
            ? Math.min(...mayorPrices)
            : Number((minPriceUsd * 0.7).toFixed(2));
        const totalStockOnline = p.variants.reduce((sum, v) => sum + v.stock_online, 0);

        formattedProducts.push({
          id: p.id,
          name: p.name,
          type: p.type,
          color: p.color,
          available_colors:
            colorsByNameMap.get(nameKey) || (p.color ? [{ id: p.id, color: p.color }] : []),
          photos: p.photos,
          price_usd: minPriceUsd,
          price_divisas_usd: minPriceDivisasUsd,
          price_mayor_usd: minPriceMayorUsd,
          price_ves: parseFloat((minPriceUsd * bcvRate).toFixed(2)),
          total_stock_online: totalStockOnline,
          variants: p.variants.map((v) => ({
            id: v.id,
            size: v.size,
            stock_online: v.stock_online,
            price_usd: Number(v.price_bcv),
            price_divisas_usd:
              Number(v.price_divisas) > 0 ? Number(v.price_divisas) : Number(v.price_bcv),
            price_bundle_usd: Number(v.price_bundle_bcv || 0),
            price_bundle_divisas_usd: Number(v.price_bundle_divisas || 0),
            price_mayor_usd:
              Number(v.price_mayor_bcv || 0) > 0
                ? Number(v.price_mayor_bcv)
                : Number((Number(v.price_bcv) * 0.7).toFixed(2)),
            price_mayor_divisas_usd: Number(v.price_mayor_divisas || 0),
          })),
        });
      }

      return { products: formattedProducts, bcvRate };
    } catch (err) {
      console.error("[Ofertas] Error loading promotional catalog:", err);
      return { products: [], bcvRate };
    }
  },
  ["ofertas-catalog"],
  { revalidate: 600, tags: ["promo"] }
);

export default async function OfertasPage() {
  // Touch public promo & store-pause states so route is tagged without opting into dynamic rendering
  await Promise.all([getPublicPromoState(), getPublicStorePauseState()]);
  const { products, bcvRate } = await getCachedOfertasCatalog();

  return <OfertasClient initialProducts={products} bcvRate={bcvRate} />;
}
