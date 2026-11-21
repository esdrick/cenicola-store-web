"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  SlidersHorizontal,
  Columns2,
  Grid3X3,
  List,
  ShoppingBag,
  RefreshCw,
} from "lucide-react";
import StoreNavbar from "@/components/store/StoreNavbar";
import StoreFooter from "@/components/store/StoreFooter";
import ProductCard from "@/components/store/ProductCard";
import CartDrawer from "@/components/store/CartDrawer";
import WishlistDrawer from "@/components/store/WishlistDrawer";
import SearchDrawer from "@/components/store/SearchDrawer";
import FilterDrawer, { type FilterState } from "@/components/store/FilterDrawer";
import QuickAddModal, {
  type QuickAddProduct,
  type QuickAddProductVariant,
} from "@/components/store/QuickAddModal";
import { useCart } from "@/components/store/CartContext";
import { useWishlist } from "@/components/store/WishlistContext";
import { usePromo } from "@/components/promo/PromoContext";
import PromoCountdown from "@/components/promo/PromoCountdown";
import { findPromoGroup } from "@/lib/promo/pricing";

export type OfertasProductItem = {
  id: string;
  name: string;
  type: string;
  color?: string | null;
  available_colors?: Array<{ id: string; color: string | null }>;
  photos: string[];
  price_usd: number;
  price_divisas_usd?: number;
  price_mayor_usd?: number;
  price_ves: number;
  total_stock_online: number;
  variants: Array<{
    id: string;
    size: string;
    stock_online: number;
    price_usd?: number;
    price_divisas_usd?: number;
    price_bundle_usd?: number;
    price_bundle_divisas_usd?: number;
    price_mayor_usd?: number;
    price_mayor_divisas_usd?: number;
  }>;
};

type OfertasClientProps = {
  initialProducts: OfertasProductItem[];
  bcvRate: number;
};

const DEFAULT_FILTERS: FilterState = {
  sortBy: "default",
  sizes: [],
  colors: [],
  minPrice: "",
  maxPrice: "",
};

const ITEMS_PER_PAGE = 24;

export default function OfertasClient({
  initialProducts,
  bcvRate,
}: OfertasClientProps) {
  const router = useRouter();
  const { promoState, isPreviewChecking } = usePromo();
  const { cartCount, addToCart, isCartOpen, openCart, closeCart } = useCart();
  const { wishlistCount } = useWishlist();

  const isInactive = !promoState.discountsLive && !promoState.bannerVisible;

  // Redirect to home on the client when campaign is inactive (after preview cookie check completes)
  useEffect(() => {
    if (!isPreviewChecking && isInactive) {
      router.replace("/");
    }
  }, [isPreviewChecking, isInactive, router]);

  // Filter catalog products dynamically against the live PromoContext groups (supports preview + scheduled start)
  const allPromoProducts = useMemo(() => {
    if (!promoState.discountsLive || promoState.groups.length === 0) return [];
    return initialProducts.filter((p) => Boolean(findPromoGroup(p.type, promoState)));
  }, [initialProducts, promoState]);

  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [searchDrawerOpen, setSearchDrawerOpen] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [quickAddModalOpen, setQuickAddModalOpen] = useState(false);
  const [quickAddTargetProduct, setQuickAddTargetProduct] = useState<QuickAddProduct | null>(null);

  // Filters, category & view mode scoped strictly to promo products
  const [selectedCategory, setSelectedCategory] = useState("");
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [viewMode, setViewMode] = useState<"large" | "compact" | "list">("large");
  const [visibleCount, setVisibleCount] = useState<number>(ITEMS_PER_PAGE);

  useEffect(() => {
    try {
      const savedView = localStorage.getItem("cenicola_catalog_view");
      if (savedView === "large" || savedView === "compact" || savedView === "list") {
        setViewMode(savedView);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleViewModeChange = (mode: "large" | "compact" | "list") => {
    setViewMode(mode);
    try {
      localStorage.setItem("cenicola_catalog_view", mode);
    } catch {
      // ignore
    }
  };

  // Derive available categories, sizes and colors ONLY from products on sale
  const offerCategories = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of allPromoProducts) {
      const raw = p.type?.trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      if (!map.has(key)) {
        const display = raw.charAt(0).toUpperCase() + raw.slice(1);
        map.set(key, display);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, "es"));
  }, [allPromoProducts]);

  const availableSizes = useMemo(() => {
    const sizesSet = new Set<string>();
    allPromoProducts.forEach((p) => {
      p.variants?.forEach((v) => {
        if (v.stock_online > 0) sizesSet.add(v.size.toUpperCase());
      });
    });
    const standardOrder = ["XS", "S", "M", "L", "XL", "XXL", "3XL"];
    return Array.from(sizesSet).sort((a, b) => {
      const idxA = standardOrder.indexOf(a);
      const idxB = standardOrder.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      return a.localeCompare(b);
    });
  }, [allPromoProducts]);

  const availableColors = useMemo(() => {
    const colorsSet = new Set<string>();
    allPromoProducts.forEach((p) => {
      if (p.color) colorsSet.add(p.color.trim());
    });
    return Array.from(colorsSet);
  }, [allPromoProducts]);

  const filteredProducts = useMemo(() => {
    return allPromoProducts
      .filter((p) => {
        if (selectedCategory) {
          if ((p.type || "").trim().toLowerCase() !== selectedCategory.trim().toLowerCase()) {
            return false;
          }
        }

        if (filters.sizes.length > 0) {
          const hasSize = p.variants?.some(
            (v) => v.stock_online > 0 && filters.sizes.includes(v.size.toUpperCase())
          );
          if (!hasSize) return false;
        }

        if (filters.colors.length > 0) {
          const prodColor = (p.color || "").toLowerCase();
          const matchesColor = filters.colors.some((c) => prodColor.includes(c.toLowerCase()));
          if (!matchesColor) return false;
        }

        if (filters.minPrice !== "" && p.price_usd < Number(filters.minPrice)) {
          return false;
        }

        if (filters.maxPrice !== "" && p.price_usd > Number(filters.maxPrice)) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (filters.sortBy === "price_asc") return a.price_usd - b.price_usd;
        if (filters.sortBy === "price_desc") return b.price_usd - a.price_usd;
        return 0;
      });
  }, [allPromoProducts, selectedCategory, filters]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount]
  );

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (filters.sortBy !== "default") count++;
    count += filters.sizes.length;
    count += filters.colors.length;
    if (filters.minPrice !== "") count++;
    if (filters.maxPrice !== "") count++;
    return count;
  }, [filters]);

  const handleCategorySelect = (cat: string) => {
    setSelectedCategory(cat);
    setVisibleCount(ITEMS_PER_PAGE);
  };

  const handleFilterChange = (newFilters: FilterState) => {
    setFilters(newFilters);
    setVisibleCount(ITEMS_PER_PAGE);
  };

  const resetAllFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSelectedCategory("");
    setVisibleCount(ITEMS_PER_PAGE);
  };

  const handleOpenQuickAddModal = (prod: QuickAddProduct) => {
    setQuickAddTargetProduct(prod);
    setQuickAddModalOpen(true);
  };

  const handleAddToCartFromModal = (variant: QuickAddProductVariant, qty: number) => {
    if (!quickAddTargetProduct) return;

    addToCart({
      variant_id: variant.id,
      product_id: quickAddTargetProduct.id,
      product_type: quickAddTargetProduct.type,
      name: quickAddTargetProduct.name,
      size: variant.size,
      color: quickAddTargetProduct.color,
      photo: quickAddTargetProduct.photos[0] || null,
      price_usd: variant.price_usd ?? quickAddTargetProduct.price_usd,
      price_divisas_usd:
        variant.price_divisas_usd ?? variant.price_usd ?? quickAddTargetProduct.price_usd,
      price_bundle_usd: variant.price_bundle_usd,
      price_bundle_divisas_usd: variant.price_bundle_divisas_usd,
      price_mayor_usd: variant.price_mayor_usd,
      price_mayor_divisas_usd: variant.price_mayor_divisas_usd,
      quantity: qty,
      stock_online: variant.stock_online,
    });
  };

  return (
    <div className="min-h-screen bg-white flex flex-col font-sans text-black">
      <StoreNavbar
        cartCount={cartCount}
        onOpenCart={openCart}
        onOpenWishlist={() => setWishlistOpen(true)}
        onOpenSearch={() => setSearchDrawerOpen(true)}
        wishlistCount={wishlistCount}
        bcvRate={bcvRate}
      />

      <main className="flex-1">
        {/* While checking preview cookie or redirecting an inactive campaign */}
        {isInactive ? (
          <section className="max-w-3xl mx-auto px-4 sm:px-8 py-20 sm:py-28 text-center space-y-4">
            <RefreshCw className="w-6 h-6 mx-auto animate-spin text-slate-400" />
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
              {isPreviewChecking ? "Cargando ofertas..." : "Redirigiendo..."}
            </p>
          </section>
        ) : !promoState.discountsLive ? (
          /* Coming Soon state when only banner is active (discounts not live yet) */
          <section className="max-w-3xl mx-auto px-4 sm:px-8 py-16 sm:py-24 text-center space-y-5">
            <div
              className="inline-flex items-center justify-center w-12 h-12 rounded-full mx-auto"
              style={{
                backgroundColor: "var(--promo-surface)",
                color: "var(--promo-accent-text)",
                border: "1px solid var(--promo-border)",
              }}
            >
              <Clock className="w-6 h-6" />
            </div>

            <span className="block text-[11px] font-bold uppercase tracking-[0.25em] text-slate-500">
              PRONTO
            </span>

            <h1 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-black">
              {promoState.campaignName || promoState.bannerTitle || "Ofertas próximamente"}
            </h1>

            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
              {promoState.bannerSubtitle ||
                "Estamos preparando precios especiales por volumen combinables. Vuelve cuando inicie la campaña para aprovecharlos."}
            </p>

            {promoState.startsAt && (
              <div
                className="inline-block px-5 py-3 rounded-xs border"
                style={{
                  backgroundColor: "var(--promo-surface)",
                  borderColor: "var(--promo-border)",
                  color: "var(--promo-accent-text)",
                }}
              >
                <PromoCountdown
                  startsAt={promoState.startsAt}
                  endsAt={promoState.endsAt}
                  discountsLive={false}
                />
              </div>
            )}

            <div className="pt-4">
              <Link
                href="/catalogo"
                className="inline-flex items-center gap-2 bg-black text-white px-7 py-3.5 text-xs font-semibold uppercase tracking-widest hover:bg-slate-800 transition-colors rounded-xs"
              >
                <span>EXPLORAR CATÁLOGO</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </section>
        ) : allPromoProducts.length === 0 ? (
          <section className="max-w-3xl mx-auto px-4 sm:px-8 py-16 text-center space-y-4">
            <p className="text-xs uppercase tracking-widest text-slate-500">
              No hay productos disponibles en promoción en este momento.
            </p>
            <Link
              href="/catalogo"
              className="inline-flex items-center gap-2 bg-black text-white px-6 py-3 text-xs uppercase tracking-widest hover:bg-slate-800 transition-colors rounded-xs"
            >
              VER CATÁLOGO COMPLETO <ArrowRight className="w-4 h-4" />
            </Link>
          </section>
        ) : (
          <div className="w-full px-4 sm:px-8 lg:px-12 py-5">
            {/* Row 1: Title on Left, Vistas + Filtros on Right (same style as /catalogo) */}
            <div className="flex items-center justify-between mb-4">
              <h1 className="font-sans text-sm sm:text-base font-normal uppercase text-black tracking-wider">
                {selectedCategory ? `Ofertas · ${selectedCategory}` : "Ofertas"}
              </h1>

              <div className="flex items-center gap-3">
                {/* View Mode Toggle Controls */}
                <div className="flex items-center gap-1 text-slate-700">
                  <button
                    type="button"
                    onClick={() => handleViewModeChange("large")}
                    className={`p-0.5 transition-colors ${
                      viewMode === "large" ? "text-black" : "text-slate-400 hover:text-black"
                    }`}
                    title="Cuadros Grandes"
                    aria-label="Cuadros Grandes"
                  >
                    <Columns2 className="w-4 h-4 stroke-[1.5]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleViewModeChange("compact")}
                    className={`p-0.5 transition-colors ${
                      viewMode === "compact" ? "text-black" : "text-slate-400 hover:text-black"
                    }`}
                    title="Cuadros Chicos"
                    aria-label="Cuadros Chicos"
                  >
                    <Grid3X3 className="w-4 h-4 stroke-[1.5]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleViewModeChange("list")}
                    className={`p-0.5 transition-colors md:hidden ${
                      viewMode === "list" ? "text-black" : "text-slate-400 hover:text-black"
                    }`}
                    title="Vista Lista (Solo Móvil)"
                    aria-label="Vista Lista"
                  >
                    <List className="w-4 h-4 stroke-[1.5]" />
                  </button>

                  <span className="text-xs text-black font-normal ml-1 hidden sm:inline">Vistas</span>
                </div>

                <span className="text-slate-300 text-xs">|</span>

                {/* Filtros Button */}
                <button
                  type="button"
                  onClick={() => setFilterDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-white text-black border border-black rounded-xs text-xs font-normal hover:bg-black hover:text-white transition-all shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filtros</span>
                  {activeFiltersCount > 0 && (
                    <span className="ml-1 px-1.5 py-0.2 bg-black text-white rounded-full text-[9px] font-bold">
                      {activeFiltersCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Row 2: Category Pills scoped ONLY to categories present in Offers */}
            {offerCategories.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-4 mb-4 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => handleCategorySelect("")}
                  className={`px-4 py-1.5 border text-xs font-normal transition-colors shrink-0 ${
                    !selectedCategory
                      ? "bg-black text-white border-black"
                      : "bg-white text-black border-slate-300 hover:border-black"
                  }`}
                >
                  Ver todo ({allPromoProducts.length})
                </button>
                {offerCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleCategorySelect(cat)}
                    className={`px-4 py-1.5 border text-xs font-normal transition-colors shrink-0 ${
                      selectedCategory.toLowerCase() === cat.toLowerCase()
                        ? "bg-black text-white border-black"
                        : "bg-white text-black border-slate-300 hover:border-black"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}

            {/* Active Filters Badges Indicator */}
            {(activeFiltersCount > 0 || selectedCategory) && (
              <div className="mb-6 flex items-center gap-2 flex-wrap text-xs bg-slate-50 p-2 border border-slate-100">
                <span className="font-normal text-slate-500 uppercase tracking-wider text-[10px]">
                  Filtros activos:
                </span>
                {selectedCategory && (
                  <span className="bg-white border border-slate-200 px-2 py-0.5 text-slate-800 text-[11px]">
                    Categoría: {selectedCategory}
                  </span>
                )}
                {filters.sortBy !== "default" && (
                  <span className="bg-white border border-slate-200 px-2 py-0.5 text-slate-800 text-[11px]">
                    Orden: {filters.sortBy === "price_asc" ? "Precio Ascendente" : "Precio Descendente"}
                  </span>
                )}
                {filters.sizes.map((s) => (
                  <span key={s} className="bg-white border border-slate-200 px-2 py-0.5 text-slate-800 text-[11px]">
                    Talla: {s}
                  </span>
                ))}
                {filters.colors.map((c) => (
                  <span key={c} className="bg-white border border-slate-200 px-2 py-0.5 text-slate-800 text-[11px]">
                    Color: {c}
                  </span>
                ))}
                {(filters.minPrice !== "" || filters.maxPrice !== "") && (
                  <span className="bg-white border border-slate-200 px-2 py-0.5 text-slate-800 text-[11px]">
                    Precio: ${filters.minPrice || 0} - ${filters.maxPrice || "Max"}
                  </span>
                )}
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-slate-500 font-normal hover:text-black ml-auto text-[11px] underline"
                >
                  Borrar todos
                </button>
              </div>
            )}

            {/* Filtered Products Grid / List */}
            {filteredProducts.length === 0 ? (
              <div className="text-center py-20 bg-white p-8 space-y-3">
                <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
                <h3 className="font-normal text-slate-800 text-sm">
                  No se encontraron prendas en oferta
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Intenta cambiar los criterios o quitar los filtros seleccionados.
                </p>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1.5 bg-black text-white text-xs px-4 py-2 font-normal hover:bg-slate-800 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Limpiar filtros
                </button>
              </div>
            ) : (
              <>
                <div
                  className={
                    viewMode === "list"
                      ? "flex flex-col border-t border-slate-200 divide-y divide-slate-100"
                      : viewMode === "compact"
                      ? "grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3"
                      : "grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-5"
                  }
                >
                  {visibleProducts.map((prod) => (
                    <ProductCard
                      key={prod.id}
                      {...prod}
                      viewMode={viewMode}
                      onQuickAdd={() => handleOpenQuickAddModal(prod)}
                    />
                  ))}
                </div>

                {visibleCount < filteredProducts.length && (
                  <div className="mt-10 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + ITEMS_PER_PAGE)}
                      className="inline-flex items-center gap-2 border border-black bg-white text-black hover:bg-black hover:text-white px-7 py-3 text-xs font-normal uppercase tracking-widest transition-colors"
                    >
                      Cargar más ({filteredProducts.length - visibleCount} restantes)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>

      <StoreFooter />

      <CartDrawer isOpen={isCartOpen} onClose={closeCart} bcvRate={bcvRate} />
      <WishlistDrawer isOpen={wishlistOpen} onClose={() => setWishlistOpen(false)} />
      <SearchDrawer
        isOpen={searchDrawerOpen}
        onClose={() => setSearchDrawerOpen(false)}
        onSearchSubmit={(q) => router.push(`/catalogo?q=${encodeURIComponent(q)}`)}
      />
      <FilterDrawer
        isOpen={filterDrawerOpen}
        onClose={() => setFilterDrawerOpen(false)}
        filters={filters}
        onFilterChange={handleFilterChange}
        onResetFilters={resetAllFilters}
        availableSizes={availableSizes}
        availableColors={availableColors}
        availableCategories={offerCategories}
        selectedCategory={selectedCategory}
        onCategorySelect={handleCategorySelect}
        totalResults={filteredProducts.length}
      />
      <QuickAddModal
        isOpen={quickAddModalOpen}
        onClose={() => setQuickAddModalOpen(false)}
        product={quickAddTargetProduct}
        onAddToCart={handleAddToCartFromModal}
        onGoToCatalog={() => router.push("/catalogo")}
        onOpenCart={openCart}
        onGoToCheckout={() => router.push("/checkout")}
        cartTotalCount={cartCount}
        bcvRate={bcvRate}
      />
    </div>
  );
}
