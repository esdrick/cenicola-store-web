import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getTasa } from "@/lib/tasa-cambio";

import { normalizeText } from "@/lib/text";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category");
    const search = searchParams.get("q");

    // Fetch live BCV rate
    const tasa = await getTasa().catch(() => null);
    const bcvRate = tasa?.rate ?? 1;

    const whereConditions: Record<string, unknown>[] = [
      { is_active: true },
      {
        variants: {
          some: {
            is_active: true,
            stock_online: { gt: 0 },
          },
        },
      },
    ];

    if (category) {
      const catLower = category.toLowerCase().trim();
      if (["mujer", "damas", "dama", "chica"].includes(catLower)) {
        whereConditions.push({
          OR: [
            { name: { contains: "mujer", mode: "insensitive" } },
            { name: { contains: "dama", mode: "insensitive" } },
            { name: { contains: "damas", mode: "insensitive" } },
            { type: { contains: "mujer", mode: "insensitive" } },
            { type: { contains: "dama", mode: "insensitive" } },
            { description: { contains: "mujer", mode: "insensitive" } },
            { description: { contains: "dama", mode: "insensitive" } },
          ],
        });
      } else if (["hombre", "caballeros", "caballero", "chico"].includes(catLower)) {
        whereConditions.push({
          OR: [
            { name: { contains: "hombre", mode: "insensitive" } },
            { name: { contains: "caballero", mode: "insensitive" } },
            { name: { contains: "caballeros", mode: "insensitive" } },
            { type: { contains: "hombre", mode: "insensitive" } },
            { type: { contains: "caballero", mode: "insensitive" } },
            { description: { contains: "hombre", mode: "insensitive" } },
            { description: { contains: "caballero", mode: "insensitive" } },
          ],
        });
      } else if (["niño", "nino"].includes(catLower)) {
        whereConditions.push({
          OR: [
            { name: { contains: "niño", mode: "insensitive" } },
            { name: { contains: "nino", mode: "insensitive" } },
            { type: { contains: "niño", mode: "insensitive" } },
            { type: { contains: "nino", mode: "insensitive" } },
            { description: { contains: "niño", mode: "insensitive" } },
            { description: { contains: "nino", mode: "insensitive" } },
          ],
        });
      } else if (["niña", "nina"].includes(catLower)) {
        whereConditions.push({
          OR: [
            { name: { contains: "niña", mode: "insensitive" } },
            { name: { contains: "nina", mode: "insensitive" } },
            { type: { contains: "niña", mode: "insensitive" } },
            { type: { contains: "nina", mode: "insensitive" } },
            { description: { contains: "niña", mode: "insensitive" } },
            { description: { contains: "nina", mode: "insensitive" } },
          ],
        });
      } else if (["niños", "niñas", "infantil", "ninos", "ninas"].includes(catLower)) {
        whereConditions.push({
          OR: [
            { name: { contains: "niño", mode: "insensitive" } },
            { name: { contains: "niña", mode: "insensitive" } },
            { name: { contains: "nino", mode: "insensitive" } },
            { name: { contains: "nina", mode: "insensitive" } },
            { name: { contains: "infantil", mode: "insensitive" } },
            { type: { contains: "niño", mode: "insensitive" } },
            { type: { contains: "niña", mode: "insensitive" } },
            { type: { contains: "infantil", mode: "insensitive" } },
            { description: { contains: "niño", mode: "insensitive" } },
            { description: { contains: "niña", mode: "insensitive" } },
            { description: { contains: "infantil", mode: "insensitive" } },
          ],
        });
      } else {
        const cleanCat = category.trim();
        const searchTerms = new Set<string>([cleanCat]);
        if (cleanCat.length > 3 && cleanCat.toLowerCase().endsWith("s")) {
          searchTerms.add(cleanCat.slice(0, -1));
        }
        const orClauses = Array.from(searchTerms).flatMap((term) => [
          { type: { contains: term, mode: "insensitive" as const } },
          { name: { contains: term, mode: "insensitive" as const } },
          { description: { contains: term, mode: "insensitive" as const } },
        ]);
        whereConditions.push({
          OR: orClauses,
        });
      }
    }

    let products = await prisma.product.findMany({
      where: { AND: whereConditions },
      select: {
        id: true,
        name: true,
        type: true,
        color: true,
        description: true,
        photos: true,
        variants: {
          where: { is_active: true, stock_online: { gt: 0 } },
          select: {
            id: true,
            size: true,
            sku: true,
            price_bcv: true,
            price_divisas: true,
            price_bundle_bcv: true,
            price_bundle_divisas: true,
            price_mayor_bcv: true,
            price_mayor_divisas: true,
            stock_online: true,
          },
          orderBy: { size: "asc" },
        },
      },
      orderBy: { created_at: "desc" },
    });

    if (search?.trim()) {
      const normQ = normalizeText(search.trim());
      const rawTerms = normQ.split(/\s+/).filter(Boolean);

      const getTermSynonyms = (t: string): string[] => {
        const syns = new Set<string>([t]);
        if (["camisetas", "camiseta", "camisa", "camisas", "franela", "franelas", "remera", "remeras", "top", "tops"].includes(t)) {
          ["camiseta", "camisetas", "camisa", "camisas", "franela", "franelas", "remera", "top"].forEach((s) => syns.add(s));
        } else if (["pantalones", "pantalon", "shorts", "short", "legging", "leggings", "jogger", "joggers", "bermuda", "bermudas", "mono", "monos"].includes(t)) {
          ["pantalon", "pantalones", "short", "shorts", "legging", "jogger", "bermuda", "mono"].forEach((s) => syns.add(s));
        } else if (["basicas", "basica", "basicos", "basico"].includes(t)) {
          ["basica", "basico", "franela"].forEach((s) => syns.add(s));
        } else if (["mujer", "damas", "dama", "chica", "chicas", "femenino"].includes(t)) {
          ["mujer", "dama", "damas", "chica", "chicas"].forEach((s) => syns.add(s));
        } else if (["hombre", "caballeros", "caballero", "chico", "chicos", "masculino"].includes(t)) {
          ["hombre", "caballero", "caballeros", "chico", "chicos"].forEach((s) => syns.add(s));
        } else if (["nino", "ninos", "infantil", "nene", "kids"].includes(t)) {
          ["nino", "ninos", "infantil"].forEach((s) => syns.add(s));
        } else if (["nina", "ninas"].includes(t)) {
          ["nina", "ninas", "infantil"].forEach((s) => syns.add(s));
        }
        return Array.from(syns);
      };

      const scoredProducts: Array<{
        product: (typeof products)[0];
        score: number;
        matchedTermsCount: number;
      }> = [];

      for (const p of products) {
        const nameNorm = normalizeText(p.name);
        const typeNorm = p.type ? normalizeText(p.type) : "";
        const colorNorm = p.color ? normalizeText(p.color) : "";
        const descNorm = p.description ? normalizeText(p.description) : "";
        const variantsNorm = p.variants
          .map((v) => `${normalizeText(v.size)} ${normalizeText(v.sku)}`)
          .join(" ");
        const fullTextNorm = `${nameNorm} ${typeNorm} ${colorNorm} ${descNorm} ${variantsNorm}`;

        let score = 0;
        let matchedTermsCount = 0;

        // Exact full phrase bonus
        if (nameNorm === normQ) {
          score += 10000;
        } else if (nameNorm.includes(normQ)) {
          score += 5000;
        } else if (fullTextNorm.includes(normQ)) {
          score += 3000;
        }

        for (const rawTerm of rawTerms) {
          const synonyms = getTermSynonyms(rawTerm);
          let termMatched = false;
          let termBestScore = 0;

          for (const syn of synonyms) {
            const isDirect = syn === rawTerm;

            if (nameNorm.includes(syn)) {
              termMatched = true;
              const isWord = new RegExp(`\\b${syn}\\b`, "i").test(nameNorm);
              const pts = (isDirect ? 200 : 100) + (isWord ? 50 : 0);
              termBestScore = Math.max(termBestScore, pts);
            }
            if (colorNorm.includes(syn)) {
              termMatched = true;
              const pts = isDirect ? 150 : 80;
              termBestScore = Math.max(termBestScore, pts);
            }
            if (typeNorm.includes(syn)) {
              termMatched = true;
              const pts = isDirect ? 120 : 60;
              termBestScore = Math.max(termBestScore, pts);
            }
            if (variantsNorm.includes(syn)) {
              termMatched = true;
              termBestScore = Math.max(termBestScore, 40);
            }
            if (descNorm.includes(syn)) {
              termMatched = true;
              termBestScore = Math.max(termBestScore, 20);
            }
          }

          if (termMatched) {
            matchedTermsCount++;
            score += termBestScore;
          }
        }

        if (matchedTermsCount > 0) {
          if (matchedTermsCount === rawTerms.length) {
            score += 2000 * rawTerms.length;
          } else {
            score += Math.round((matchedTermsCount / rawTerms.length) * 500);
          }

          scoredProducts.push({ product: p, score, matchedTermsCount });
        }
      }

      const maxTermsMatched =
        scoredProducts.length > 0
          ? Math.max(...scoredProducts.map((sp) => sp.matchedTermsCount))
          : 0;

      let filteredScored = scoredProducts;
      if (rawTerms.length >= 2 && maxTermsMatched >= 2) {
        const minTermsToKeep =
          maxTermsMatched === rawTerms.length ? Math.max(2, rawTerms.length - 1) : maxTermsMatched;
        filteredScored = scoredProducts.filter((sp) => sp.matchedTermsCount >= minTermsToKeep);
      }

      filteredScored.sort((a, b) => b.score - a.score);
      products = filteredScored.map((sp) => sp.product);
    }

    // Query sibling colors for all matched products
    const productNames = Array.from(new Set(products.map((p) => p.name.trim())));
    const siblingProducts = productNames.length > 0
      ? await prisma.product.findMany({
          where: {
            name: { in: productNames, mode: "insensitive" },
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
            color: true,
          },
        })
      : [];

    // Map by normalized product name
    const colorsByNameMap = new Map<string, Array<{ id: string; color: string }>>();
    for (const sib of siblingProducts) {
      if (!sib.color) continue;
      const key = sib.name.trim().toLowerCase();
      const list = colorsByNameMap.get(key) || [];
      if (!list.some((item) => item.color.toLowerCase() === sib.color!.toLowerCase())) {
        list.push({ id: sib.id, color: sib.color });
      }
      colorsByNameMap.set(key, list);
    }

    // Deduplicate products by normalized name so each garment model appears only once in the catalog
    const seenProductNames = new Set<string>();
    const uniqueProducts: typeof products = [];
    for (const p of products) {
      const nameKey = p.name.trim().toLowerCase();
      if (!seenProductNames.has(nameKey)) {
        seenProductNames.add(nameKey);
        uniqueProducts.push(p);
      }
    }

    const data = uniqueProducts.map((p) => {
      const minPriceUsd = Math.min(...p.variants.map((v) => Number(v.price_bcv)));
      const minPriceDivisasUsd = Math.min(
        ...p.variants.map((v) => (Number(v.price_divisas) > 0 ? Number(v.price_divisas) : Number(v.price_bcv)))
      );
      const mayorPrices = p.variants
        .map((v) => Number(v.price_mayor_bcv))
        .filter((pm) => pm > 0);
      const minPriceMayorUsd =
        mayorPrices.length > 0
          ? Math.min(...mayorPrices)
          : Number((minPriceUsd * 0.7).toFixed(2));
      const minPriceVes = minPriceUsd * bcvRate;
      const totalStockOnline = p.variants.reduce((sum, v) => sum + v.stock_online, 0);
      const nameKey = p.name.trim().toLowerCase();
      const availableColors = colorsByNameMap.get(nameKey) || (p.color ? [{ id: p.id, color: p.color }] : []);

      return {
        id: p.id,
        name: p.name,
        type: p.type,
        color: p.color,
        available_colors: availableColors,
        description: p.description,
        photos: p.photos,
        price_usd: minPriceUsd,
        price_divisas_usd: minPriceDivisasUsd,
        price_mayor_usd: minPriceMayorUsd,
        price_ves: parseFloat(minPriceVes.toFixed(2)),
        total_stock_online: totalStockOnline,
        variants: p.variants.map((v) => {
          const variantMayor =
            Number(v.price_mayor_bcv || 0) > 0
              ? Number(v.price_mayor_bcv)
              : Number((Number(v.price_bcv) * 0.7).toFixed(2));
          return {
            id: v.id,
            size: v.size,
            sku: v.sku,
            stock_online: v.stock_online,
            price_usd: Number(v.price_bcv),
            price_divisas_usd: Number(v.price_divisas) > 0 ? Number(v.price_divisas) : Number(v.price_bcv),
            price_bundle_usd: Number(v.price_bundle_bcv || 0),
            price_bundle_divisas_usd: Number(v.price_bundle_divisas || 0),
            price_mayor_usd: variantMayor,
            price_mayor_divisas_usd: Number(v.price_mayor_divisas || 0),
            price_ves: parseFloat((Number(v.price_bcv) * bcvRate).toFixed(2)),
          };
        }),
      };
    });

    // Query all distinct active categories from the database across all active products with stock
    const [allTypesResult, pillsSetting] = await Promise.all([
      prisma.product.findMany({
        where: {
          is_active: true,
          variants: {
            some: {
              is_active: true,
              stock_online: { gt: 0 },
            },
          },
        },
        select: { type: true },
        distinct: ["type"],
      }),
      prisma.systemSetting
        .findUnique({ where: { key: "store_catalog_pills" } })
        .catch(() => null),
    ]);

    const rawDbCategories = Array.from(
      new Set(allTypesResult.map((t) => t.type?.trim()).filter(Boolean))
    ) as string[];

    const defaultCategories = ["Mujer", "Hombre", "Niños"];
    const defaultCategoryMap = new Map<string, string>();
    for (const d of defaultCategories) {
      defaultCategoryMap.set(d.toLowerCase(), d);
    }
    for (const c of rawDbCategories) {
      const trimmed = c.trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (!defaultCategoryMap.has(lower)) {
        const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
        defaultCategoryMap.set(lower, capitalized);
      }
    }
    const defaultAllCategories = Array.from(defaultCategoryMap.values());

    let categories: string[] = defaultAllCategories;
    let mainCategories: string[] = defaultAllCategories;

    if (pillsSetting?.value) {
      try {
        const parsed = JSON.parse(pillsSetting.value);
        const itemsList: unknown[] | null = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.items)
          ? parsed.items
          : Array.isArray(parsed?.pills)
          ? parsed.pills
          : Array.isArray(parsed?.main_categories)
          ? parsed.main_categories
          : null;

        if (itemsList) {
          const configuredMain: string[] = [];
          const configuredMainSeen = new Set<string>();
          const allOrderedMap = new Map<string, string>();

          for (const item of itemsList) {
            if (typeof item === "string") {
              const name = item.trim();
              if (!name) continue;
              const lower = name.toLowerCase();
              const displayName = defaultCategoryMap.get(lower) || name;
              if (!configuredMainSeen.has(lower)) {
                configuredMainSeen.add(lower);
                configuredMain.push(displayName);
              }
              if (!allOrderedMap.has(lower)) {
                allOrderedMap.set(lower, displayName);
              }
            } else if (item && typeof item === "object") {
              const obj = item as Record<string, unknown>;
              const rawName = obj.name ?? obj.label ?? "";
              const name = typeof rawName === "string" ? rawName.trim() : "";
              if (!name) continue;
              const lower = name.toLowerCase();
              const displayName = name;
              const isVisible =
                obj.visible !== undefined
                  ? Boolean(obj.visible)
                  : obj.enabled !== undefined
                  ? Boolean(obj.enabled)
                  : obj.active !== undefined
                  ? Boolean(obj.active)
                  : true;

              if (isVisible && !configuredMainSeen.has(lower)) {
                configuredMainSeen.add(lower);
                configuredMain.push(displayName);
              }
              if (!allOrderedMap.has(lower)) {
                allOrderedMap.set(lower, displayName);
              }
            }
          }

          for (const cat of defaultAllCategories) {
            const lower = cat.toLowerCase();
            if (!allOrderedMap.has(lower)) {
              allOrderedMap.set(lower, cat);
            }
          }

          mainCategories = configuredMain;
          categories = Array.from(allOrderedMap.values());
        }
      } catch (parseErr) {
        console.error("Invalid JSON in store_catalog_pills setting:", parseErr);
      }
    }

    return NextResponse.json(
      {
        data,
        categories,
        main_categories: mainCategories,
        bcv_rate: bcvRate,
        bcv_date: tasa?.date ?? null,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=0, s-maxage=5, stale-while-revalidate=15",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching store products:", error);
    return NextResponse.json({ error: "Error al cargar productos de la tienda" }, { status: 500 });
  }
}
