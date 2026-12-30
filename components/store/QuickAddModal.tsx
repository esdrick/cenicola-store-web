"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import SafeImage from "@/components/ui/SafeImage";
import { X, Minus, Plus, ShoppingBag, ArrowRight, Check, ShoppingCart } from "lucide-react";
import { getColorHex } from "@/lib/colors";
import { getOptimizedCloudinaryUrl } from "@/lib/cloudinary";
import { usePromo } from "@/components/promo/PromoContext";
import { useCart } from "@/components/store/CartContext";
import { useStorePause } from "@/components/store/StorePauseContext";
import { calculateCart, findPromoGroup } from "@/lib/promo/pricing";

export type QuickAddProductVariant = {
  id: string;
  size: string;
  stock_online: number;
  price_usd?: number;
  price_divisas_usd?: number;
  price_bundle_usd?: number;
  price_bundle_divisas_usd?: number;
  price_mayor_usd?: number;
  price_mayor_divisas_usd?: number;
};

export type QuickAddProduct = {
  id: string;
  name: string;
  type: string;
  color?: string | null;
  photos: string[];
  price_usd: number;
  price_divisas_usd?: number;
  bcv_rate?: number;
  variants: QuickAddProductVariant[];
};

type QuickAddModalProps = {
  isOpen: boolean;
  onClose: () => void;
  product: QuickAddProduct | null;
  onAddToCart: (variant: QuickAddProductVariant, quantity: number) => void;
  onGoToCatalog?: () => void;
  onOpenCart?: () => void;
  onGoToCheckout?: () => void;
  cartTotalCount?: number;
  bcvRate?: number;
};

export default function QuickAddModal({
  isOpen,
  onClose,
  product,
  onAddToCart,
  onGoToCatalog,
  onOpenCart,
  onGoToCheckout,
  cartTotalCount = 0,
}: QuickAddModalProps) {
  const router = useRouter();
  const { promoState, paymentMethod } = usePromo();
  const { cart } = useCart();
  const { pauseState } = useStorePause();
  const isStorePaused = pauseState.isEffectivelyPaused;
  const [selectedVariant, setSelectedVariant] = useState<QuickAddProductVariant | null>(null);
  const [quantity, setQuantity] = useState<number>(1);
  const [isAdded, setIsAdded] = useState<boolean>(false);

  // Auto-select first available variant in stock when product changes or modal opens
  useEffect(() => {
    if (product && product.variants && product.variants.length > 0) {
      const firstAvailable = product.variants.find((v) => v.stock_online > 0);
      setSelectedVariant(firstAvailable || product.variants[0]);
      setQuantity(1);
      setIsAdded(false);
    }
  }, [product, isOpen]);

  if (!isOpen || !product) return null;

  const mainPhoto = product.photos && product.photos[0] ? product.photos[0] : "";
  const hexBg = getColorHex(product.color);

  const baseBcvUsd = selectedVariant?.price_usd ?? product.price_usd;
  const baseDivisaUsd =
    selectedVariant?.price_divisas_usd ?? product.price_divisas_usd ?? baseBcvUsd;
  const basePriceUsd = paymentMethod === "divisa" && baseDivisaUsd > 0 ? baseDivisaUsd : baseBcvUsd;

  const itemQuantity = quantity;
  const projectedTotalItems = isAdded ? cartTotalCount : cartTotalCount + itemQuantity;

  // Use calculateCart (single source of truth) on existing cart + projected item
  const existingCartInputs = cart.map((c) => ({
    variantId: c.variant_id,
    productId: c.product_id,
    productType: c.product_type,
    quantity: c.quantity,
    priceBcv: c.price_usd,
    priceDivisa: c.price_divisas_usd,
    priceBundleBcv: c.price_bundle_usd,
    priceBundleDivisa: c.price_bundle_divisas_usd,
    priceMayorBcv: c.price_mayor_usd,
    priceMayorDivisa: c.price_mayor_divisas_usd,
  }));

  const projectedItemInput = {
    variantId: selectedVariant?.id || "__projected__",
    productId: product.id,
    productType: product.type,
    quantity: itemQuantity,
    priceBcv: baseBcvUsd,
    priceDivisa: baseDivisaUsd,
    priceBundleBcv: selectedVariant?.price_bundle_usd,
    priceBundleDivisa: selectedVariant?.price_bundle_divisas_usd,
    priceMayorBcv: selectedVariant?.price_mayor_usd,
    priceMayorDivisa: selectedVariant?.price_mayor_divisas_usd,
  };

  // When already added, cart already contains the added quantity; otherwise append projected item
  const calcInputs = isAdded
    ? existingCartInputs.length > 0
      ? existingCartInputs
      : [projectedItemInput]
    : [...existingCartInputs, projectedItemInput];

  const pricingResult = calculateCart(calcInputs, promoState, paymentMethod);
  const matchedLine = isAdded
    ? pricingResult.items.find((l) => l.variantId === projectedItemInput.variantId) ??
      pricingResult.items[pricingResult.items.length - 1]
    : pricingResult.items[pricingResult.items.length - 1];

  const promoGroup = promoState.discountsLive ? findPromoGroup(product.type, promoState) : null;
  const promoGroupSummary = promoGroup
    ? pricingResult.groupSummaries.find((g) => g.groupId === promoGroup.id) ?? null
    : null;

  const unitPrice = matchedLine ? matchedLine.finalUnitPrice : basePriceUsd;
  const subtotalUsd = parseFloat((unitPrice * itemQuantity).toFixed(2));
  const hasPromoPrice = Boolean(matchedLine?.hasPromo);
  const legacyTierLabel =
    projectedTotalItems >= 6 ? "Mayor" : projectedTotalItems >= 3 ? "Paquete" : undefined;

  const handleConfirmAdd = () => {
    if (isStorePaused || !selectedVariant || selectedVariant.stock_online <= 0) return;
    onAddToCart(selectedVariant, itemQuantity);
    setIsAdded(true);
  };

  const handleKeepShopping = () => {
    onClose();
    if (onGoToCatalog) {
      onGoToCatalog();
    }
  };

  const handleGoToCheckout = () => {
    onClose();
    if (onGoToCheckout) {
      onGoToCheckout();
    } else if (onOpenCart) {
      onOpenCart();
    } else {
      router.push("/checkout");
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden font-sans">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-xs transition-opacity duration-300 animate-in fade-in"
        onClick={onClose}
      />

      {/* Container: Bottom Sheet on Mobile, Centered Modal on Desktop - Slides Upwards */}
      <div className="fixed inset-x-0 bottom-0 sm:inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div
          className="w-full max-w-full sm:max-w-md bg-white rounded-none shadow-2xl overflow-hidden flex flex-col max-h-[90vh] sm:max-h-[85vh] transition-all transform duration-300 animate-in slide-in-from-bottom ease-out text-black border border-slate-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-white sticky top-0 z-10">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-none bg-black animate-pulse" />
              <h3 className="text-xs font-semibold uppercase tracking-widest text-black">
                {isAdded ? "¡AÑADIDO AL CARRITO!" : "SELECCIONAR CANTIDAD"}
              </h3>
            </div>
            <button
              onClick={onClose}
              className="text-slate-500 hover:text-black transition-colors p-1.5 hover:bg-slate-100 rounded-none"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4 stroke-[1.8]" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="p-5 overflow-y-auto space-y-4">
            {/* Product Summary Header Card */}
            <div className="flex gap-4 p-3 bg-slate-50 border border-slate-100 rounded-none">
              <div className="relative w-16 h-20 bg-slate-200 overflow-hidden shrink-0 rounded-none">
                <SafeImage
                  src={getOptimizedCloudinaryUrl(mainPhoto, 400)}
                  alt={product.name}
                  fill
                  sizes="80px"
                  cloudinaryWidth={400}
                  loading="lazy"
                  className="object-cover object-center"
                />
              </div>

              <div className="flex-1 min-w-0 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    {product.color && (
                      <span
                        className="w-2.5 h-2.5 border border-slate-300 rounded-none inline-block shrink-0"
                        style={{ backgroundColor: hexBg }}
                        title={product.color}
                      />
                    )}
                    <span className="text-[10px] text-slate-400 font-normal uppercase tracking-wider line-clamp-1">
                      {product.type} {product.color && `· ${product.color}`}
                    </span>
                  </div>
                  <h4 className="font-semibold text-xs text-black uppercase tracking-wider line-clamp-1 mt-0.5">
                    {product.name}
                  </h4>
                </div>

                <div className="flex items-baseline gap-2">
                  <span
                    className="font-bold text-sm tracking-tight"
                    style={hasPromoPrice ? { color: "var(--promo-accent-text)" } : { color: "#000000" }}
                  >
                    ${unitPrice.toFixed(2)}
                  </span>
                  {unitPrice < basePriceUsd && (
                    <span className="text-[10px] text-slate-400 line-through">
                      ${basePriceUsd.toFixed(2)}
                    </span>
                  )}
                  {hasPromoPrice ? (
                    <span
                      className="text-[9px] font-semibold px-1.5 py-0.2 rounded-none uppercase tracking-wider"
                      style={{
                        backgroundColor: "var(--promo-badge-bg)",
                        color: "var(--promo-badge-fg)",
                      }}
                    >
                      {promoState.badgeText} {matchedLine?.promoTier}+
                    </span>
                  ) : legacyTierLabel ? (
                    <span className="text-[9px] font-semibold bg-black text-white px-1.5 py-0.2 rounded-none uppercase tracking-wider">
                      {legacyTierLabel}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Volume / Promo Tier Incentive Progress Banner */}
            {promoGroup && promoGroupSummary ? (
              <div
                className="border p-2.5 rounded-none text-[10px] font-normal flex justify-between items-center gap-2"
                style={{
                  backgroundColor: "var(--promo-surface)",
                  borderColor: "var(--promo-border)",
                  color: "var(--promo-accent-text)",
                }}
              >
                <span className="font-medium">
                  {promoGroupSummary.nextTier !== null && promoGroupSummary.remainingForNextTier > 0 ? (
                    <>
                      Llevas <strong>{promoGroupSummary.totalQuantity}</strong>{" "}
                      {promoGroupSummary.totalQuantity === 1 ? "pieza" : "piezas"} · Agrega{" "}
                      <strong>{promoGroupSummary.remainingForNextTier}</strong> más para el precio de{" "}
                      <strong>
                        {promoGroupSummary.nextTier}+
                        {promoGroupSummary.nextTierPrice !== null
                          ? ` ($${promoGroupSummary.nextTierPrice.toFixed(2)} c/u)`
                          : ""}
                      </strong>
                    </>
                  ) : (
                    <>
                      ✓ <strong>¡Descuento {promoState.badgeText} activo!</strong> (
                      {promoGroupSummary.totalQuantity} piezas · ${unitPrice.toFixed(2)} c/u)
                    </>
                  )}
                </span>
                <span
                  className="text-[9px] px-1.5 py-0.5 font-bold uppercase shrink-0 rounded-none"
                  style={{
                    backgroundColor: "var(--promo-badge-bg)",
                    color: "var(--promo-badge-fg)",
                  }}
                >
                  {promoGroupSummary.activeTier ? `${promoGroupSummary.activeTier}+` : promoState.badgeText}
                </span>
              </div>
            ) : (
              <div className="bg-slate-100 border border-slate-200 p-2.5 rounded-none text-[10px] text-slate-600 font-normal space-y-1">
                {projectedTotalItems < 3 && (
                  <div className="flex justify-between items-center">
                    <span>
                      {cartTotalCount > 0 && !isAdded ? (
                        <>
                          Tienes <strong className="text-black font-semibold">{cartTotalCount}</strong> en carrito + <strong className="text-black font-semibold">{itemQuantity}</strong> nueva ({projectedTotalItems} total) · Agrega <strong className="text-black font-semibold">{3 - projectedTotalItems}</strong> más para <strong>Precio Paquete</strong>
                        </>
                      ) : (
                        <>
                          Agrega <strong className="text-black font-semibold">{3 - projectedTotalItems}</strong> {3 - projectedTotalItems === 1 ? "prenda más" : "prendas más"} para activar <strong>Precio Paquete</strong>
                        </>
                      )}
                    </span>
                    <span className="text-[9px] bg-white px-1.5 py-0.5 border border-slate-300 font-bold uppercase shrink-0 ml-2 rounded-none">
                      Detal
                    </span>
                  </div>
                )}

                {projectedTotalItems >= 3 && projectedTotalItems < 6 && (
                  <div className="flex justify-between items-center text-emerald-700 font-medium">
                    <span>
                      {cartTotalCount > 0 && !isAdded ? (
                        <>
                          ✓ <strong>¡Precio Paquete activo!</strong> ({cartTotalCount} en carrito + {itemQuantity} nueva = {projectedTotalItems} total) · ¡Agrega <strong className="text-black font-semibold">{6 - projectedTotalItems}</strong> más para <strong>Mayor</strong>!
                        </>
                      ) : (
                        <>
                          ✓ <strong>¡Precio Paquete activo!</strong> · ¡Agrega <strong className="text-black font-semibold">{6 - projectedTotalItems}</strong> más para <strong>Mayor</strong>!
                        </>
                      )}
                    </span>
                    <span className="text-[9px] bg-emerald-600 text-white px-1.5 py-0.5 font-bold uppercase shrink-0 ml-2 rounded-none">
                      Paquete
                    </span>
                  </div>
                )}

                {projectedTotalItems >= 6 && (
                  <div className="flex justify-between items-center text-emerald-800 font-semibold">
                    <span>
                      {cartTotalCount > 0 && !isAdded ? (
                        <>
                          ★ <strong>¡Precio al Mayor activo!</strong> ({cartTotalCount} en carrito + {itemQuantity} nueva = {projectedTotalItems} prendas en total)
                        </>
                      ) : (
                        <>
                          ★ <strong>¡Precio al Mayor activo!</strong> (6+ prendas seleccionadas)
                        </>
                      )}
                    </span>
                    <span className="text-[9px] bg-black text-white px-1.5 py-0.5 font-bold uppercase shrink-0 ml-2 rounded-none">
                      Mayor
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Size Selector */}
            {!isAdded && (
              <div className="space-y-2 pt-1">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-black">
                    TALLA SELECCIONADA: {selectedVariant?.size}
                  </span>
                  {selectedVariant && selectedVariant.stock_online <= 3 && selectedVariant.stock_online > 0 && (
                    <span className="text-[9px] text-amber-600 font-semibold uppercase tracking-wider">
                      ¡Solo {selectedVariant.stock_online} disponibles!
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {product.variants.map((v) => {
                    const isSelected = selectedVariant?.id === v.id;
                    const outOfStock = v.stock_online <= 0;
                    return (
                      <button
                        key={v.id}
                        onClick={() => {
                          if (!outOfStock) {
                            setSelectedVariant(v);
                            setQuantity(1);
                          }
                        }}
                        disabled={outOfStock}
                        className={`px-3.5 py-2 min-w-[44px] border text-xs font-semibold uppercase tracking-wider transition-all rounded-none ${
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
            )}

            {/* Quantity Selector Counter (Shein Style) */}
            {!isAdded && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-black">CANTIDAD A AGREGAR:</span>
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider">
                    Máximo: {selectedVariant?.stock_online || 1}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center border border-black rounded-none overflow-hidden bg-white">
                    <button
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={quantity <= 1}
                      className="w-10 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-100 hover:text-black transition-colors disabled:opacity-30 disabled:pointer-events-none active:scale-95"
                      aria-label="Restar cantidad"
                    >
                      <Minus className="w-3.5 h-3.5 stroke-[2]" />
                    </button>
                    <span className="w-12 text-center text-sm font-bold text-black select-none">
                      {quantity}
                    </span>
                    <button
                      onClick={() =>
                        setQuantity((q) =>
                          Math.min(selectedVariant?.stock_online || 99, q + 1)
                        )
                      }
                      disabled={quantity >= (selectedVariant?.stock_online || 1)}
                      className="w-10 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-100 hover:text-black transition-colors disabled:opacity-30 disabled:pointer-events-none active:scale-95"
                      aria-label="Sumar cantidad"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[2]" />
                    </button>
                  </div>

                  {/* Preset quick buttons (Shein style) */}
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {[1, 2, 3, 6].map((presetQty) => (
                      <button
                        key={presetQty}
                        onClick={() =>
                          setQuantity(
                            Math.min(selectedVariant?.stock_online || 99, presetQty)
                          )
                        }
                        disabled={presetQty > (selectedVariant?.stock_online || 0)}
                        className={`px-2.5 py-1.5 text-[10px] font-bold border rounded-none transition-colors ${
                          quantity === presetQty
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:border-black disabled:opacity-30"
                        }`}
                      >
                        +{presetQty}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Subtotal Calculation Display */}
            <div className="pt-3 border-t border-slate-100 flex justify-between items-center">
              <span className="text-xs font-normal text-slate-500 uppercase tracking-wider">
                SUBTOTAL ({quantity} {quantity === 1 ? "unidad" : "unidades"}):
              </span>
              <div className="text-right">
                <span className="text-lg font-bold text-black tracking-tight block">
                  ${subtotalUsd.toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="p-5 border-t border-slate-100 bg-white space-y-2.5">
            {!isAdded ? (
              <button
                onClick={handleConfirmAdd}
                disabled={isStorePaused || !selectedVariant || selectedVariant.stock_online <= 0}
                className="w-full bg-black hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold uppercase tracking-widest py-3.5 px-4 rounded-none transition-all flex items-center justify-center gap-2 active:scale-[0.99] shadow-xs"
              >
                <ShoppingBag className="w-4 h-4 stroke-[1.8]" />
                {isStorePaused
                  ? "DISPONIBLE PRÓXIMAMENTE"
                  : !selectedVariant || selectedVariant.stock_online <= 0
                  ? "AGOTADO EN TIENDA"
                  : `CONFIRMAR Y AÑADIR · $${subtotalUsd.toFixed(2)}`}
              </button>
            ) : (
              <div className="space-y-2.5 animate-in fade-in">
                {/* Success Banner */}
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-none flex items-center gap-2 text-emerald-800 text-xs font-semibold uppercase tracking-wider justify-center">
                  <Check className="w-4 h-4 text-emerald-600 stroke-[2.5]" />
                  Prenda(s) añadida(s) correctamente
                </div>

                {/* Return / Cart Decision Buttons (Shein Shein UX) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    onClick={handleKeepShopping}
                    className="w-full bg-white hover:bg-slate-50 text-black border border-black text-[11px] font-semibold uppercase tracking-wider py-3 px-3 rounded-none transition-colors flex items-center justify-center gap-1.5"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" /> SEGUIR COMPRANDO
                  </button>

                  <button
                    onClick={handleGoToCheckout}
                    className="w-full bg-black hover:bg-slate-800 text-white text-[11px] font-semibold uppercase tracking-wider py-3 px-3 rounded-none transition-colors flex items-center justify-center gap-1.5"
                  >
                    FINALIZAR COMPRA <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
