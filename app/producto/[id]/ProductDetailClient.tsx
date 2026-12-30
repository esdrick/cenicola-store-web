"use client";

import { useState, useEffect } from "react";
import SafeImage from "@/components/ui/SafeImage";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import StoreNavbar from "@/components/store/StoreNavbar";
import StoreFooter from "@/components/store/StoreFooter";
import ProductCard from "@/components/store/ProductCard";
import CartDrawer from "@/components/store/CartDrawer";
import WishlistDrawer from "@/components/store/WishlistDrawer";
import SearchDrawer from "@/components/store/SearchDrawer";
import QuickAddModal, { type QuickAddProduct, type QuickAddProductVariant } from "@/components/store/QuickAddModal";
import { useWishlist } from "@/components/store/WishlistContext";
import { useCart } from "@/components/store/CartContext";
import { useStorePause } from "@/components/store/StorePauseContext";
import ProductDetailSkeleton from "@/components/store/ProductDetailSkeleton";
import PromoProductTierTable from "@/components/promo/PromoProductTierTable";
import { usePromo } from "@/components/promo/PromoContext";
import { findPromoGroup } from "@/lib/promo/pricing";
import { ArrowLeft, AlertCircle, Bookmark, ShoppingBag, Tag } from "lucide-react";
import { getColorHex, isLightColor } from "@/lib/colors";
import { getOptimizedCloudinaryUrl } from "@/lib/cloudinary";

type VariantType = {
  id: string;
  size: string;
  sku: string;
  stock_online: number;
  price_usd: number;
  price_divisas_usd?: number;
  price_bundle_usd?: number;
  price_bundle_divisas_usd?: number;
  price_mayor_usd?: number;
  price_mayor_divisas_usd?: number;
  price_ves: number;
};

type ProductSiblingType = {
  id: string;
  name: string;
  type: string;
  color?: string | null;
  description?: string | null;
  photos: string[];
  price_usd: number;
  price_divisas_usd?: number;
  price_mayor_usd?: number;
  price_ves: number;
  total_stock_online?: number;
  variants: VariantType[];
};

type ProductDetailType = ProductSiblingType & {
  bcv_rate: number;
  siblings?: ProductSiblingType[];
};

type RelatedProductType = {
  id: string;
  name: string;
  type: string;
  color?: string | null;
  available_colors?: Array<{ id: string; color: string | null }>;
  photos: string[];
  price_usd: number;
  price_ves: number;
  total_stock_online: number;
  variants: Array<{ id: string; size: string; stock_online: number }>;
};

export default function ProductDetailClient() {
  const params = useParams();
  const router = useRouter();
  const productId = params?.id as string;

  const [product, setProduct] = useState<ProductDetailType | null>(null);
  const [relatedProducts, setRelatedProducts] = useState<RelatedProductType[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPhoto, setSelectedPhoto] = useState<string>("");
  const [selectedVariant, setSelectedVariant] = useState<VariantType | null>(null);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [searchDrawerOpen, setSearchDrawerOpen] = useState(false);
  const [quickAddModalOpen, setQuickAddModalOpen] = useState(false);
  const [quickAddTargetProduct, setQuickAddTargetProduct] = useState<QuickAddProduct | null>(null);

  const { cartCount, addToCart, isCartOpen, openCart, closeCart } = useCart();
  const { pauseState } = useStorePause();
  const isStorePaused = pauseState.isEffectivelyPaused;
  const { isInWishlist, toggleWishlist, wishlistCount } = useWishlist();
  const { promoState } = usePromo();

  useEffect(() => {
    if (!productId) return;
    setLoading(true);
    fetch(`/api/store/products/${productId}`)
      .then((res) => res.json())
      .then((resData) => {
        const p = resData?.data;
        if (p && !resData.error) {
          const uniquePhotos = Array.from(new Set((p.photos || []) as string[]));
          setProduct({ ...p, photos: uniquePhotos });
          if (uniquePhotos.length > 0) {
            setSelectedPhoto(uniquePhotos[0]);
          }
          const available = p.variants?.find((v: VariantType) => v.stock_online > 0);
          if (available) setSelectedVariant(available);
          else if (p.variants && p.variants.length > 0) setSelectedVariant(p.variants[0]);

          fetch(`/api/store/products?category=${encodeURIComponent(p.type)}`)
            .then((r) => r.json())
            .then((catData) => {
              if (catData.data) {
                const filtered = catData.data.filter((item: RelatedProductType) => item.id !== p.id);
                setRelatedProducts(filtered.slice(0, 4));
              }
            })
            .catch(() => null);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [productId]);

  const handleSelectColor = (sibling: ProductSiblingType) => {
    if (!product || sibling.id === product.id) return;

    const uniquePhotos = Array.from(new Set((sibling.photos || []) as string[]));
    setProduct((prev) => (prev ? { ...sibling, bcv_rate: prev.bcv_rate, siblings: prev.siblings } : null));

    if (uniquePhotos.length > 0) {
      setSelectedPhoto(uniquePhotos[0]);
    } else {
      setSelectedPhoto("");
    }

    const available = sibling.variants?.find((v: VariantType) => v.stock_online > 0);
    if (available) {
      setSelectedVariant(available);
    } else if (sibling.variants && sibling.variants.length > 0) {
      setSelectedVariant(sibling.variants[0]);
    } else {
      setSelectedVariant(null);
    }

    // Update browser URL without full reload
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `/producto/${sibling.id}`);
    }
  };

  const handleOpenQuickAddModal = (prodToModal?: QuickAddProduct) => {
    const target = prodToModal || (product as QuickAddProduct | null);
    if (!target) return;
    setQuickAddTargetProduct(target);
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
      price_divisas_usd: variant.price_divisas_usd ?? variant.price_usd ?? quickAddTargetProduct.price_usd,
      price_bundle_usd: variant.price_bundle_usd,
      price_bundle_divisas_usd: variant.price_bundle_divisas_usd,
      price_mayor_usd: variant.price_mayor_usd,
      price_mayor_divisas_usd: variant.price_mayor_divisas_usd,
      quantity: qty,
      stock_online: variant.stock_online,
    });
  };

  if (loading) {
    return <ProductDetailSkeleton />;
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-white flex flex-col font-sans">
        <StoreNavbar
          cartCount={cartCount}
          onOpenCart={openCart}
          onOpenWishlist={() => setWishlistOpen(true)}
          onOpenSearch={() => setSearchDrawerOpen(true)}
          wishlistCount={wishlistCount}
        />
        <main className="max-w-5xl mx-auto px-4 py-16 flex-1 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-slate-300 mx-auto" />
          <h2 className="text-xs font-normal uppercase tracking-wider text-black">Prenda No Encontrada</h2>
          <p className="text-[11px] text-slate-400">El producto no está disponible o fue retirado del catálogo.</p>
          <Link
            href="/catalogo"
            className="inline-block bg-black text-white px-5 py-2 text-[11px] font-normal uppercase tracking-widest hover:bg-slate-800 transition-colors"
          >
            Volver a la colección
          </Link>
        </main>
        <StoreFooter />
        <SearchDrawer
          isOpen={searchDrawerOpen}
          onClose={() => setSearchDrawerOpen(false)}
          onSearchSubmit={(q) => router.push(`/catalogo?q=${encodeURIComponent(q)}`)}
        />
        <CartDrawer isOpen={isCartOpen} onClose={closeCart} />
        <WishlistDrawer isOpen={wishlistOpen} onClose={() => setWishlistOpen(false)} />
      </div>
    );
  }

  const bcvPriceUsd = (selectedVariant ? selectedVariant.price_usd : product.price_usd) ?? 0;
  const divisasPriceUsd = (selectedVariant?.price_divisas_usd ?? product.price_divisas_usd ?? bcvPriceUsd);
  const hasDivisasDiscount = divisasPriceUsd > 0 && divisasPriceUsd < bcvPriceUsd;
  const divisasSavings = bcvPriceUsd - divisasPriceUsd;

  const isFavorite = isInWishlist(product.id);
  const hexBg = getColorHex(product.color);

  return (
    <div className="min-h-screen bg-white flex flex-col font-sans text-black">
      <StoreNavbar
        cartCount={cartCount}
        onOpenCart={openCart}
        onOpenWishlist={() => setWishlistOpen(true)}
        onOpenSearch={() => setSearchDrawerOpen(true)}
        wishlistCount={wishlistCount}
        bcvRate={product.bcv_rate}
      />

      {/* Contained Max-Width Layout for Refined Proportions */}
      <main className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex-1">
        {/* Minimal Back Breadcrumb */}
        <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-2.5">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined" && window.history.length > 1) {
                router.back();
              } else {
                router.push("/catalogo");
              }
            }}
            className="inline-flex items-center gap-1 text-[11px] font-normal uppercase tracking-wider text-black hover:opacity-60 transition-opacity cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Volver
          </button>
          <span className="text-[10px] text-slate-400 uppercase tracking-widest font-normal">
            COLECCIÓN / {product.type}
          </span>
        </div>

        {/* Product Details Compact Grid (6 cols / 6 cols layout) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Column: Photo Showcase (6 cols) */}
          <div className="lg:col-span-6 flex flex-col-reverse md:flex-row gap-3">
            {/* Compact Thumbnail Strip */}
            {product.photos.length > 1 && (
              <div className="flex md:flex-col gap-2 overflow-x-auto md:overflow-y-auto no-scrollbar shrink-0">
                {product.photos.map((photo, idx) => (
                  <button
                    key={idx}
                    onClick={() => setSelectedPhoto(photo)}
                    className={`relative w-12 md:w-14 aspect-[3/4] bg-slate-100 overflow-hidden border transition-all shrink-0 ${
                      selectedPhoto === photo ? "border-black" : "border-slate-200 opacity-60 hover:opacity-100"
                    }`}
                  >
                    <SafeImage
                      src={getOptimizedCloudinaryUrl(photo, 400)}
                      alt={`${product.name} ${idx}`}
                      fill
                      sizes="60px"
                      cloudinaryWidth={400}
                      loading="lazy"
                      className="object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Featured Photo (Controlled Compact Height) */}
            <div className="relative aspect-[3/4] w-full max-w-md mx-auto bg-slate-100 overflow-hidden flex-1">
              <SafeImage
                src={getOptimizedCloudinaryUrl(selectedPhoto, 1000)}
                alt={product.name}
                fill
                priority
                cloudinaryWidth={1000}
                sizes="(max-width: 1024px) 100vw, 45vw"
                className="object-cover object-center"
              />
              {promoState.discountsLive && findPromoGroup(product.type, promoState) && (
                <span
                  className="absolute top-3 right-3 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest rounded-xs z-10"
                  style={{
                    backgroundColor: "var(--promo-badge-bg)",
                    color: "var(--promo-badge-fg)",
                  }}
                >
                  {promoState.badgeText}
                </span>
              )}
            </div>
          </div>

          {/* Right Column: Refined Minimal Details Panel (6 cols) */}
          <div className="lg:col-span-6 space-y-4 pt-1">
            {/* Refined Title & Price */}
            <div>
              <h1 className="font-sans text-base sm:text-lg font-normal uppercase tracking-wider text-black">
                {product.name}
              </h1>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="font-bold text-black text-xl tracking-tight">
                  ${bcvPriceUsd.toFixed(2)}
                </span>
                <span className="text-[10px] font-semibold text-slate-500 uppercase">
                  BCV
                </span>
              </div>

              {/* Sección 1: Descuento en Divisa (solo cuando no hay promo activa en este producto) */}
              {hasDivisasDiscount && !(promoState.discountsLive && findPromoGroup(product.type, promoState)) && (
                <div className="mt-2.5">
                  <span className="inline-block text-[10px] uppercase tracking-wider text-black bg-slate-100 px-2 py-0.5 border border-slate-200 font-normal">
                    ${divisasPriceUsd.toFixed(2)} PAGANDO EN DIVISA
                  </span>
                  <p className="mt-1 text-[9px] sm:text-[10px] text-slate-400 font-normal uppercase tracking-wider">
                    Ahorra ${divisasSavings.toFixed(2)} pagando en USD, Zelle o USDT
                  </p>
                </div>
              )}

              {/* Escalera de precios promocional (oculto cuando no aplica) */}
              <PromoProductTierTable
                productType={product.type}
                baseBcvPrice={bcvPriceUsd}
                baseDivisaPrice={divisasPriceUsd}
                bundleBcvPrice={selectedVariant?.price_bundle_usd}
                bundleDivisaPrice={selectedVariant?.price_bundle_divisas_usd}
                mayorBcvPrice={selectedVariant?.price_mayor_usd}
                mayorDivisaPrice={selectedVariant?.price_mayor_divisas_usd}
              />

              {/* Sección 2: Descuentos por Paquete y Al Mayor (solo cuando no hay promo activa en este producto) */}
              {!(promoState.discountsLive && findPromoGroup(product.type, promoState)) && (
                <div className="mt-2.5">
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-emerald-950 bg-emerald-50 px-2 py-0.5 border border-emerald-200/80 font-normal">
                    <Tag className="w-3 h-3 text-emerald-700 stroke-[1.8] shrink-0" />
                    <span>DESCUENTOS POR PAQUETE Y AL MAYOR</span>
                  </span>

                  <p className="mt-1 text-[9px] sm:text-[10px] text-slate-400 font-normal uppercase tracking-wider">
                    Lleva a partir de 3 o más piezas combinables y consigue un descuento por paquete y al mayor
                  </p>
                </div>
              )}
            </div>

            {/* Color Selector */}
            {(product.color || (product.siblings && product.siblings.length > 0)) && (
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex justify-between items-center text-[11px] font-normal">
                  <span className="inline-flex items-center gap-1.5 uppercase tracking-wider text-black">
                    <span>Color:</span>
                    {(!product.siblings || product.siblings.length <= 1) && product.color && (
                      <span
                        className={`w-3.5 h-3.5 rounded-full inline-block shrink-0 ${
                          isLightColor(product.color) ? "border border-slate-300" : "border border-black/10"
                        }`}
                        style={{ backgroundColor: hexBg }}
                        title={product.color}
                      />
                    )}
                    <strong className="font-semibold">{product.color || "Único"}</strong>
                  </span>
                  {product.siblings && product.siblings.length > 1 && (
                    <span className="text-[10px] text-slate-400 font-normal uppercase tracking-wider">
                      {product.siblings.length} colores disponibles
                    </span>
                  )}
                </div>

                {product.siblings && product.siblings.length > 1 && (
                  <div className="flex items-center gap-2.5 flex-wrap pt-0.5">
                    {product.siblings.map((sib) => {
                      const isSelected = sib.id === product.id;
                      const sibColor = sib.color || "Color";
                      const sibHex = getColorHex(sib.color);
                      const isLight = isLightColor(sib.color);
                      const isOutStock = (sib.total_stock_online ?? 0) <= 0;

                      return (
                        <button
                          key={sib.id}
                          type="button"
                          onClick={() => handleSelectColor(sib)}
                          className={`group relative p-0.5 rounded-full transition-all cursor-pointer flex items-center justify-center ${
                            isSelected
                              ? "ring-2 ring-black ring-offset-2 scale-105"
                              : isOutStock
                              ? "opacity-40 hover:opacity-80 ring-1 ring-slate-200 ring-offset-1"
                              : "hover:scale-110 hover:ring-1 hover:ring-slate-400 hover:ring-offset-1"
                          }`}
                          title={isOutStock ? `${sibColor} (Sin existencias)` : sibColor}
                          aria-label={sibColor}
                        >
                          {/* Circular Color Swatch */}
                          <span
                            className={`w-6 h-6 rounded-full block relative overflow-hidden transition-all ${
                              isLight ? "border border-slate-300" : "border border-black/10"
                            }`}
                            style={{ backgroundColor: sibHex }}
                          >
                            {isOutStock && (
                              <span className="absolute inset-0 flex items-center justify-center">
                                <span className="w-full h-px bg-slate-500 rotate-45 transform block" />
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Size Selector */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex justify-between items-center text-[11px] font-normal">
                <span className="uppercase tracking-wider text-black">Talla:</span>
                {selectedVariant && selectedVariant.stock_online <= 3 && selectedVariant.stock_online > 0 && (
                  <span className="text-[10px] text-black font-medium uppercase tracking-wider">
                    ¡Últimas unidades!
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {product.variants.map((v) => {
                  const isSelected = selectedVariant?.id === v.id;
                  const outOfStock = v.stock_online <= 0;
                  return (
                    <button
                      key={v.id}
                      onClick={() => {
                        if (!outOfStock) setSelectedVariant(v);
                      }}
                      disabled={outOfStock}
                      className={`px-3.5 py-1.5 min-w-[42px] border text-[11px] font-normal uppercase transition-all shrink-0 ${
                        isSelected
                          ? "bg-black text-white border-black"
                          : outOfStock
                          ? "bg-slate-100 text-slate-300 border-slate-200 cursor-not-allowed line-through"
                          : "bg-white text-black border-slate-300 hover:border-black"
                      }`}
                    >
                      {v.size}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center gap-2.5">
                {isStorePaused ? (
                  <button
                    type="button"
                    disabled
                    className="flex-1 bg-neutral-100 text-neutral-500 border border-neutral-300 font-normal py-3.5 px-5 text-[11px] uppercase tracking-widest flex items-center justify-center gap-2 cursor-not-allowed select-none"
                  >
                    DISPONIBLE PRÓXIMAMENTE
                  </button>
                ) : (
                  <button
                    onClick={() => handleOpenQuickAddModal()}
                    disabled={!selectedVariant || selectedVariant.stock_online <= 0}
                    className="flex-1 bg-black text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 font-normal py-3.5 px-5 text-[11px] uppercase tracking-widest transition-colors flex items-center justify-center gap-2 rounded-xs shadow-xs"
                  >
                    <ShoppingBag className="w-4 h-4 stroke-[1.8]" />
                    {!selectedVariant || selectedVariant.stock_online <= 0
                      ? "AGOTADO EN TIENDA"
                      : `AÑADIR A LA CESTA · $${bcvPriceUsd.toFixed(2)}`}
                  </button>
                )}

                <button
                  onClick={() =>
                    toggleWishlist({
                      id: product.id,
                      name: product.name,
                      type: product.type,
                      color: product.color,
                      photos: product.photos,
                      price_usd: bcvPriceUsd,
                      price_ves: 0,
                      total_stock_online: product.variants?.reduce((s, v) => s + v.stock_online, 0) || 0,
                    })
                  }
                  className={`p-3.5 border transition-colors flex items-center justify-center shrink-0 rounded-xs ${
                    isFavorite
                      ? "border-black bg-black text-white"
                      : "border-slate-300 bg-white text-black hover:border-black"
                  }`}
                  title={isFavorite ? "Eliminar de la lista de deseos" : "Agregar a la lista de deseos"}
                  aria-label="Guardar en favoritos"
                >
                  <Bookmark className={`w-4 h-4 ${isFavorite ? "fill-white text-white" : "stroke-[1.5]"}`} />
                </button>
              </div>
              {isStorePaused && (
                <p className="text-[10px] text-neutral-500 uppercase tracking-wider leading-relaxed">
                  {pauseState.periodLabel
                    ? `${pauseState.periodLabel} · Puedes guardar esta prenda en favoritos mientras reanudamos las compras.`
                    : "Puedes guardar esta prenda en favoritos mientras reanudamos las compras en línea."}
                </p>
              )}
            </div>

            {/* Product Description */}
            {product.description && (
              <div className="pt-4 border-t border-slate-100 space-y-1.5">
                <h4 className="text-[11px] font-normal uppercase tracking-wider text-black">
                  Detalles del producto:
                </h4>
                <p className="text-[11px] text-slate-500 leading-relaxed font-normal">
                  {product.description}
                </p>
              </div>
            )}

            {/* Lefties Service Value Props */}
            <div className="pt-4 border-t border-slate-100 grid grid-cols-2 gap-3 text-[10px] text-slate-500 font-normal">
              <div>
                <span className="font-medium text-black block uppercase tracking-wider">Envíos Nacionales</span>
                <p className="text-[10px] text-slate-400 mt-0.5">Despacho vía MRW, Zoom y Tealca.</p>
              </div>
              <div>
                <span className="font-medium text-black block uppercase tracking-wider">Tasa BCV Oficial</span>
                <p className="text-[10px] text-slate-400 mt-0.5">Pagos en Bs y USD garantizados.</p>
              </div>
            </div>
          </div>
        </div>

        {/* Related Products Grid (Lefties "TAMBIÉN TE PUEDE GUSTAR") */}
        {relatedProducts.length > 0 && (
          <section className="mt-14 pt-8 border-t border-slate-100">
            <div className="flex justify-between items-end mb-5">
              <h3 className="font-sans text-sm sm:text-base font-normal uppercase tracking-wider text-black">
                TAMBIÉN TE PUEDE GUSTAR
              </h3>
              <Link
                href="/catalogo"
                className="text-[11px] font-normal uppercase tracking-wider text-black hover:opacity-60 transition-opacity"
              >
                Ver Colección
              </Link>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
              {relatedProducts.map((rel) => (
                <ProductCard
                  key={rel.id}
                  {...rel}
                  viewMode="large"
                  onQuickAdd={(pProps) =>
                    handleOpenQuickAddModal({
                      id: pProps.id,
                      name: pProps.name,
                      type: pProps.type,
                      color: pProps.color,
                      photos: pProps.photos,
                      price_usd: pProps.price_usd,
                      variants: (pProps.variants || []) as QuickAddProductVariant[],
                      bcv_rate: product.bcv_rate,
                    })
                  }
                />
              ))}
            </div>
          </section>
        )}
      </main>

      <StoreFooter />

      <QuickAddModal
        isOpen={quickAddModalOpen}
        onClose={() => setQuickAddModalOpen(false)}
        product={quickAddTargetProduct}
        onAddToCart={handleAddToCartFromModal}
        onGoToCatalog={() => {
          if (typeof window !== "undefined" && window.history.length > 1) {
            router.back();
          } else {
            router.push("/catalogo");
          }
        }}
        onGoToCheckout={() => router.push("/checkout")}
        onOpenCart={openCart}
        cartTotalCount={cartCount}
        bcvRate={product.bcv_rate}
      />

      <SearchDrawer
        isOpen={searchDrawerOpen}
        onClose={() => setSearchDrawerOpen(false)}
        onSearchSubmit={(q) => router.push(`/catalogo?q=${encodeURIComponent(q)}`)}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={closeCart}
        bcvRate={product.bcv_rate}
      />

      <WishlistDrawer
        isOpen={wishlistOpen}
        onClose={() => setWishlistOpen(false)}
      />
    </div>
  );
}
