import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";
import { generateOrderNumber, normalizeReference } from "@/lib/order-utils";
import { getTasa } from "@/lib/tasa-cambio";
import { sendOrderCreatedEmail } from "@/lib/email";
import { isDivisasPaymentMethod } from "@/lib/whatsapp";
import { checkRateLimit } from "@/lib/rate-limiter";
import { getPromoState } from "@/lib/promo/server";
import { getFreshStorePauseState } from "@/lib/store-pause/server";
import { calculateCart, fromCents, roundUpUsdTotal, toCents } from "@/lib/promo/pricing";
import type { PaymentType } from "@/app/generated/prisma/client";

class PriceMismatchError extends Error {
  updatedPricing: ReturnType<typeof calculateCart>;
  promoState: Awaited<ReturnType<typeof getPromoState>>;
  constructor(
    updatedPricing: ReturnType<typeof calculateCart>,
    promoState: Awaited<ReturnType<typeof getPromoState>>
  ) {
    super("La promoción terminó o cambió. Actualizamos tus precios: revisa el total antes de confirmar");
    this.name = "PriceMismatchError";
    this.updatedPricing = updatedPricing;
    this.promoState = promoState;
  }
}

function getSecret() {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) return null;
  return new TextEncoder().encode(secret);
}

function normalizePaymentType(rawType: string): PaymentType {
  const str = String(rawType || "").toLowerCase().trim();
  if (str.includes("movil") || str.includes("pago_movil")) return "pago_movil";
  if (str.includes("zelle")) return "zelle";
  if (str.includes("usdt")) return "usdt";
  if (str.includes("transferencia")) return "transferencia";
  if (str.includes("efectivo")) return "efectivo_usd";
  return "pago_movil";
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const NAME_REGEX = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s'-]{2,50}$/;

function sanitize(str: string): string {
  return String(str || "").replace(/<[^>]*>?/gm, "").trim();
}

// POST /api/store/checkout — Public Checkout endpoint for customers
const ENABLE_WEB_CHECKOUT = true; // Set to true to enable direct web form checkout

export async function POST(request: NextRequest) {
  if (!ENABLE_WEB_CHECKOUT) {
    return NextResponse.json(
      { error: "El checkout directo web no está habilitado. Realiza tu compra a través de WhatsApp." },
      { status: 403 }
    );
  }

  // 0. Authoritative uncached check: block all web orders when store purchases are paused
  const pauseState = await getFreshStorePauseState();
  if (pauseState.isEffectivelyPaused) {
    const periodSuffix = pauseState.periodLabel ? ` (${pauseState.periodLabel})` : "";
    return NextResponse.json(
      {
        error: `Las compras en línea están pausadas temporalmente${periodSuffix}. Puedes seguir explorando el catálogo y volver pronto.`,
        code: "STORE_PAUSED",
        pause_state: pauseState,
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "127.0.0.1";
    
    // Check authenticated customer session cookie if present
    let authenticatedAccountId: string | null = null;
    try {
      const cookieStore = await cookies();
      const token = cookieStore.get("cenicola_customer_session")?.value;
      const secret = getSecret();
      if (token && secret) {
        const { payload } = await jwtVerify(token, secret);
        if (payload?.id) {
          authenticatedAccountId = String(payload.id);
        }
      }
    } catch {
      // Guest checkout session
    }

    // 1. IP Rate Limiter Check (Max 5 checkout requests per minute)
    const rateCheck = checkRateLimit(ip, 5, 60 * 1000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Demasiados intentos de pedido. Por favor espera 1 minuto antes de reintentar." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body) return NextResponse.json({ error: "Cuerpo de solicitud inválido" }, { status: 400 });

    const {
      customer_name,
      customer_lastname,
      doc_type,
      doc_number,
      customer_phone,
      customer_email,
      address,
      shipping_company,
      notes,
      items,
      payment,
      expected_total,
      hp_field,
      form_loaded_at,
    } = body;

    // 2. Invisible Honeypot Bot Trap Check
    if (hp_field && String(hp_field).trim().length > 0) {
      return NextResponse.json({ error: "Solicitud de checkout no válida" }, { status: 400 });
    }

    // 3. Human Submit Delay Check (< 800ms submission is an automated script)
    if (form_loaded_at) {
      const elapsedMs = Date.now() - Number(form_loaded_at);
      if (elapsedMs < 800) {
        return NextResponse.json({ error: "Procesamiento demasiado rápido. Intenta de nuevo." }, { status: 400 });
      }
    }

    const cleanName = sanitize(customer_name);
    const cleanLastname = sanitize(customer_lastname);
    const cleanEmail = sanitize(customer_email).toLowerCase();
    const cleanDocNumber = sanitize(doc_number).toUpperCase();
    const cleanPhone = sanitize(customer_phone);
    const cleanAddress = sanitize(address);
    const cleanShippingCompany = sanitize(shipping_company);
    const cleanNotes = sanitize(notes).slice(0, 300);
    const reference = sanitize(payment?.reference).slice(0, 30);

    // Enterprise Field Validations
    if (!cleanName || cleanName.length < 2 || cleanName.length > 50 || !NAME_REGEX.test(cleanName)) {
      return NextResponse.json({ error: "Nombre inválido (debe tener entre 2 y 50 caracteres alfabéticos)" }, { status: 400 });
    }

    if (!cleanLastname || cleanLastname.length < 2 || cleanLastname.length > 50 || !NAME_REGEX.test(cleanLastname)) {
      return NextResponse.json({ error: "Apellido inválido (debe tener entre 2 y 50 caracteres alfabéticos)" }, { status: 400 });
    }

    if (!cleanEmail || cleanEmail.length > 100 || !EMAIL_REGEX.test(cleanEmail)) {
      return NextResponse.json({ error: "Ingresa un correo electrónico válido (ejemplo: cliente@dominio.com)" }, { status: 400 });
    }

    const DOC_TYPES = ["V", "P", "J", "E"];
    if (!DOC_TYPES.includes(doc_type)) {
      return NextResponse.json({ error: "Tipo de documento inválido" }, { status: 400 });
    }

    if (!cleanDocNumber || cleanDocNumber.length < 5 || cleanDocNumber.length > 12) {
      return NextResponse.json({ error: "Cédula o RIF inválido (debe tener entre 5 y 12 caracteres)" }, { status: 400 });
    }

    if (!cleanPhone || cleanPhone.length < 7 || cleanPhone.length > 20) {
      return NextResponse.json({ error: "Teléfono inválido (debe tener entre 7 y 20 caracteres)" }, { status: 400 });
    }

    if (!cleanAddress || cleanAddress.length > 250) {
      return NextResponse.json({ error: "Dirección de envío completa requerida (máximo 250 caracteres)" }, { status: 400 });
    }

    if (!cleanShippingCompany) {
      return NextResponse.json({ error: "Empresa o modalidad de envío requerida" }, { status: 400 });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "El carrito de compras está vacío" }, { status: 400 });
    }

    if (!payment || !payment.payment_type) {
      return NextResponse.json({ error: "Debes seleccionar un método de pago" }, { status: 400 });
    }

    const validPaymentType = normalizePaymentType(payment.payment_type);
    const isCash = validPaymentType === "efectivo_bs" || validPaymentType === "efectivo_usd";
    const isZelle = validPaymentType === "zelle";
    const zelleHolder = sanitize(payment?.zelle_holder || "");

    if (isZelle && (!zelleHolder || zelleHolder.length < 3)) {
      return NextResponse.json({ error: "Nombre y apellido del titular de la cuenta Zelle requerido" }, { status: 400 });
    }

    if (!isCash) {
      if (!reference) {
        return NextResponse.json({ error: "Número de referencia de pago requerido" }, { status: 400 });
      }
      if (isZelle) {
        if (reference.length < 6 || reference.length > 20) {
          return NextResponse.json({ error: "El número de referencia de Zelle debe tener entre 6 y 20 caracteres" }, { status: 400 });
        }
      } else {
        if (reference.length !== 8) {
          return NextResponse.json({ error: "El número de referencia debe tener exactamente los últimos 8 dígitos" }, { status: 400 });
        }
      }
    }

    if (!isCash && (!payment.payment_photo || !String(payment.payment_photo).trim())) {
      return NextResponse.json({ error: "La foto o captura del comprobante de pago es obligatoria" }, { status: 400 });
    }

    const customer_id_doc = `${doc_type}-${cleanDocNumber}`;
    const tasaResult = await getTasa().catch(() => null);
    const tasaId = tasaResult?.id ?? null;
    const tasaRate = tasaResult?.rate ?? 1;

    // Check duplicate reference in DB
    let refHash: string | null = null;
    if (!isCash && reference) {
      refHash = normalizeReference(reference);
      if (refHash) {
        const dup = await prisma.orderPayment.findFirst({
          where: {
            reference_hash: refHash,
            payment_type: validPaymentType,
            status: { not: "rechazado" },
          },
          include: { order: { select: { order_number: true } } },
        });
        if (dup) {
          return NextResponse.json(
            { error: "La referencia de pago ingresada ya fue registrada previamente. Por favor verifique el número de referencia." },
            { status: 409 }
          );
        }
      }
    }

    // Re-read real promo state on the server (ALWAYS ignores preview mode)
    const promoState = await getPromoState({ allowPreview: false });

    // Determine payment method
    const cleanPaymentStr = `${payment?.payment_type || ""} ${payment?.payment_name || ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const isDivisasPayment =
      Boolean(payment?.is_divisas) ||
      isDivisasPaymentMethod(cleanPaymentStr) ||
      isDivisasPaymentMethod(validPaymentType);
    const pricingMethod = isDivisasPayment ? "divisas" : "bcv";
    const promoPaymentMethod = isDivisasPayment ? "divisa" : "bcv";

    const pickPrice = (specific: number, ...fallbacks: number[]): number => {
      if (specific > 0) return specific;
      for (const f of fallbacks) {
        if (f > 0) return f;
      }
      return specific;
    };

    // Aggregate requested quantities per variant to handle duplicate line items safely
    const aggregatedQuantities = new Map<string, number>();
    for (const item of items) {
      const vId = String(item.variant_id || "").trim();
      if (!vId) continue;
      const qty = Math.max(1, Number(item.quantity) || 1);
      aggregatedQuantities.set(vId, (aggregatedQuantities.get(vId) || 0) + qty);
    }

    const sortedVariantIds = Array.from(aggregatedQuantities.keys()).sort();
    if (sortedVariantIds.length === 0) {
      return NextResponse.json({ error: "El carrito no contiene productos válidos." }, { status: 400 });
    }

    // Process Order in Prisma Transaction with Pessimistic Locking (FOR UPDATE)
    const result = await prisma.$transaction(async (tx) => {
      // 1. Lock all requested variants in deterministic order to prevent race condition overselling and deadlocks
      const lockedVariantsMap = new Map<
        string,
        {
          id: string;
          product_id: string;
          size: string;
          sku: string;
          stock_total: number;
          stock_online: number;
          stock_store: number;
          price_bcv: unknown;
          price_divisas: unknown;
          price_bundle_bcv: unknown;
          price_bundle_divisas: unknown;
          price_mayor_bcv: unknown;
          price_mayor_divisas: unknown;
          is_active: boolean;
        }
      >();

      for (const varId of sortedVariantIds) {
        const lockedRows = await tx.$queryRaw<
          Array<{
            id: string;
            product_id: string;
            size: string;
            sku: string;
            stock_total: number;
            stock_online: number;
            stock_store: number;
            price_bcv: unknown;
            price_divisas: unknown;
            price_bundle_bcv: unknown;
            price_bundle_divisas: unknown;
            price_mayor_bcv: unknown;
            price_mayor_divisas: unknown;
            is_active: boolean;
          }>
        >`
          SELECT id, product_id, size, sku, stock_total, stock_online, stock_store,
                 price_bcv, price_divisas, price_bundle_bcv, price_bundle_divisas,
                 price_mayor_bcv, price_mayor_divisas, is_active
          FROM product_variants
          WHERE id = ${varId}
          FOR UPDATE
        `;

        if (!lockedRows || lockedRows.length === 0) {
          throw new Error("Uno de los productos seleccionados ya no está disponible.");
        }

        const variantRow = lockedRows[0];
        const totalReq = aggregatedQuantities.get(varId) || 1;

        if (!variantRow.is_active) {
          throw new Error(`La prenda en talla ${variantRow.size} ya no se encuentra activa para la venta.`);
        }

        if (variantRow.stock_online < totalReq) {
          throw new Error(
            `Lo sentimos, el producto en talla ${variantRow.size} (SKU: ${variantRow.sku}) se ha agotado o no cuenta con suficiente stock (${variantRow.stock_online} disponible).`
          );
        }

        lockedVariantsMap.set(varId, variantRow);
      }

      // Fetch parent products to verify is_active, read product.type, and build rich order snapshots
      const productIds = Array.from(new Set(Array.from(lockedVariantsMap.values()).map((v) => v.product_id)));
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, name: true, type: true, color: true, is_active: true },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));

      // 2. Build authoritative pricing inputs from DB rows (never trusting browser prices)
      const validatedLineEntries: Array<{
        variant: NonNullable<ReturnType<typeof lockedVariantsMap.get>>;
        product: NonNullable<ReturnType<typeof productMap.get>>;
        qty: number;
        baseBcvPrice: number;
        baseDivisaPrice: number;
        bundleBcvPrice: number;
        bundleDivisaPrice: number;
        mayorBcvPrice: number;
        mayorDivisaPrice: number;
      }> = [];

      for (const item of items) {
        const variant = lockedVariantsMap.get(item.variant_id);
        const product = variant ? productMap.get(variant.product_id) : null;

        if (!variant || !variant.is_active || !product || !product.is_active) {
          throw new Error("Algunos productos de tu carrito ya no están disponibles.");
        }

        const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
        const baseBcvPrice = Number(variant.price_bcv || 0);
        const baseDivisaPrice = pickPrice(Number(variant.price_divisas || 0), baseBcvPrice);
        const bundleBcvPrice = pickPrice(Number(variant.price_bundle_bcv || 0), baseBcvPrice);
        const bundleDivisaPrice = pickPrice(Number(variant.price_bundle_divisas || 0), baseDivisaPrice, baseBcvPrice);
        const mayorBcvPrice = pickPrice(Number(variant.price_mayor_bcv || 0), baseBcvPrice);
        const mayorDivisaPrice = pickPrice(Number(variant.price_mayor_divisas || 0), baseDivisaPrice, baseBcvPrice);

        validatedLineEntries.push({
          variant,
          product,
          qty,
          baseBcvPrice,
          baseDivisaPrice,
          bundleBcvPrice,
          bundleDivisaPrice,
          mayorBcvPrice,
          mayorDivisaPrice,
        });
      }

      const pricingResult = calculateCart(
        validatedLineEntries.map((entry) => ({
          variantId: entry.variant.id,
          productId: entry.product.id,
          productType: entry.product.type,
          quantity: entry.qty,
          priceBcv: entry.baseBcvPrice,
          priceDivisa: entry.baseDivisaPrice,
          priceBundleBcv: entry.bundleBcvPrice,
          priceBundleDivisa: entry.bundleDivisaPrice,
          priceMayorBcv: entry.mayorBcvPrice,
          priceMayorDivisa: entry.mayorDivisaPrice,
        })),
        promoState,
        promoPaymentMethod
      );

      // Verify client-seen total matches server-recalculated total (catches promo expiration/changes mid-checkout)
      if (expected_total !== undefined && expected_total !== null) {
        const clientTotalCents = toCents(expected_total);
        const serverTotalCents = toCents(pricingResult.total);
        if (clientTotalCents !== serverTotalCents) {
          throw new PriceMismatchError(pricingResult, promoState);
        }
      }

      const totalUsd = roundUpUsdTotal(pricingResult.total);
      const orderItems = validatedLineEntries.map((entry, idx) => {
        const calcLine = pricingResult.items[idx];
        return {
          variant_id: entry.variant.id,
          quantity: entry.qty,
          unit_price_usd: calcLine.finalUnitPrice,
          subtotal_usd: calcLine.finalSubtotal,
          originalUnitPrice: calcLine.hasPromo ? calcLine.originalUnitPrice : null,
          promoCampaignName: calcLine.hasPromo ? promoState.campaignName : null,
          promoGroupName: calcLine.hasPromo ? calcLine.promoGroupName : null,
          promoTier: calcLine.hasPromo ? calcLine.promoTier : null,
          snapshot: {
            product_name: entry.product.name,
            product_type: entry.product.type,
            color: entry.product.color,
            size: entry.variant.size,
            sku: entry.variant.sku,
            price_bcv: entry.baseBcvPrice,
            price_divisas: entry.baseDivisaPrice,
            price_bundle_bcv: entry.bundleBcvPrice,
            price_bundle_divisas: entry.bundleDivisaPrice,
            price_mayor_bcv: entry.mayorBcvPrice,
            price_mayor_divisas: entry.mayorDivisaPrice,
          },
        };
      });

      // 3. Smart CustomerAccount Resolution & Update
      let customerAccountId: string | null = authenticatedAccountId;
      let existingAccount = customerAccountId
        ? await tx.customerAccount.findUnique({ where: { id: customerAccountId } })
        : null;

      if (!existingAccount && cleanEmail) {
        existingAccount = await tx.customerAccount.findUnique({
          where: { email: cleanEmail },
        });
        if (existingAccount) {
          customerAccountId = existingAccount.id;
        }
      }

      if (existingAccount) {
        await tx.customerAccount.update({
          where: { id: existingAccount.id },
          data: {
            doc_type: (doc_type as "V" | "P" | "J" | "E") || existingAccount.doc_type || "V",
            doc_number: cleanDocNumber || existingAccount.doc_number,
            phone: cleanPhone || existingAccount.phone,
          },
        });
      }

      // 4. System User placeholder for online web order
      const systemAdmin = await tx.user.findFirst({ where: { role: "admin" } });
      const createdById = systemAdmin?.id ?? null;

      const zelleTag = isZelle && zelleHolder ? `[Titular Zelle: ${zelleHolder}] ` : "";
      const fullNotes = `[Correo Web: ${cleanEmail}] ${zelleTag}${cleanNotes}`.trim();

      // 5. Create Order linked to CustomerAccount
      const orderNumber = await generateOrderNumber(tx, "WEB");
      const order = await tx.order.create({
        data: {
          order_number: orderNumber,
          channel: "online",
          status: "pendiente_pago",
          customer_account_id: customerAccountId,
          customer_name: customer_name.trim(),
          customer_lastname: customer_lastname.trim(),
          customer_id_doc,
          address: address.trim(),
          shipping_company: shipping_company.trim(),
          total_usd: totalUsd,
          total_bcv_usd: pricingMethod === "bcv" ? totalUsd : 0,
          total_divisas_usd: pricingMethod === "divisas" ? totalUsd : 0,
          exchange_rate_id: tasaId,
          notes: fullNotes,
          created_by: createdById,
        },
      });

      // 6. Create Order Items & deduct online stock safely & register inventory movements
      for (const item of orderItems) {
        await tx.orderItem.create({
          data: {
            order_id: order.id,
            variant_id: item.variant_id,
            quantity: item.quantity,
            unit_price_usd: item.unit_price_usd,
            subtotal_usd: item.subtotal_usd,
            quantity_bcv: pricingMethod === "bcv" ? item.quantity : 0,
            quantity_divisas: pricingMethod === "divisas" ? item.quantity : 0,
            subtotal_bcv_usd: pricingMethod === "bcv" ? item.subtotal_usd : 0,
            subtotal_divisas_usd: pricingMethod === "divisas" ? item.subtotal_usd : 0,
            variant_snapshot: item.snapshot,
            originalUnitPrice: item.originalUnitPrice,
            promoCampaignName: item.promoCampaignName,
            promoGroupName: item.promoGroupName,
            promoTier: item.promoTier,
          },
        });

        const lockedVariant = lockedVariantsMap.get(item.variant_id);
        if (lockedVariant) {
          const currentOnline = lockedVariant.stock_online;
          const newOnline = currentOnline - item.quantity;
          if (newOnline < 0) {
            throw new Error(`Stock insuficiente para procesar la prenda ${item.snapshot.product_name} (${item.snapshot.size}).`);
          }
          const newTotal = newOnline + lockedVariant.stock_store;

          // Update locally tracked stock for remaining iterations
          lockedVariant.stock_online = newOnline;
          lockedVariant.stock_total = newTotal;

          await tx.productVariant.update({
            where: { id: item.variant_id },
            data: { stock_online: newOnline, stock_total: newTotal },
          });

          await tx.inventoryMovement.create({
            data: {
              variant_id: item.variant_id,
              type: "salida_venta",
              channel: "online",
              qty_before: currentOnline,
              qty_change: -item.quantity,
              qty_after: newOnline,
              reason: `Venta E-Commerce Web orden #${orderNumber}`,
              order_id: order.id,
              created_by: createdById,
            },
          });
        }
      }

      // 7. Create Order Payment
      const today = new Date().toISOString().slice(0, 10);
      const isVesPayment = ["efectivo_bs", "transferencia", "pago_movil"].includes(validPaymentType);
      const paidAmtUsd = roundUpUsdTotal(totalUsd);
      const paidAmtVes = isVesPayment ? parseFloat((paidAmtUsd * tasaRate).toFixed(2)) : null;

      const finalRef = isCash
        ? "EFECTIVO"
        : isZelle && zelleHolder
        ? `${reference} (Titular: ${zelleHolder})`
        : reference;

      await tx.orderPayment.create({
        data: {
          order_id: order.id,
          payment_type: validPaymentType,
          amount_usd: paidAmtUsd,
          amount_ves: paidAmtVes,
          exchange_rate_id: isVesPayment ? tasaId : null,
          payment_date: new Date(today),
          reference: finalRef,
          reference_hash: refHash,
          payment_photo: payment.payment_photo?.trim() || null,
          status: "pendiente",
        },
      });

      // Compute saved promo savings directly from persisted order items and order total
      const hasAnyPromoItem = orderItems.some((item) => item.promoTier !== null);
      const savedOriginalTotalCents = orderItems.reduce(
        (sum, item) => sum + toCents(item.originalUnitPrice ?? item.unit_price_usd) * item.quantity,
        0
      );
      const savedPromoSavings = hasAnyPromoItem
        ? Math.max(0, fromCents(savedOriginalTotalCents - toCents(totalUsd)))
        : 0;
      const savedCampaignName =
        savedPromoSavings > 0
          ? orderItems.find((item) => item.promoCampaignName)?.promoCampaignName ?? undefined
          : undefined;

      return {
        order_number: orderNumber,
        total_usd: totalUsd,
        total_ves: isVesPayment ? (paidAmtVes ?? undefined) : undefined,
        promo_savings: savedPromoSavings,
        promo_campaign_name: savedCampaignName,
        customer_email: customer_email.trim().toLowerCase(),
        customer_name: customer_name.trim(),
        shipping_company: shipping_company.trim(),
        address: address.trim(),
        payment_type: validPaymentType,
      };
    });

    const host = request.headers.get("host") || "localhost:3000";
    const protocol = request.headers.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || `${protocol}://${host}`;

    // 8. Send confirmation email to customer (await execution for Vercel serverless stability)
    const emailRes = await sendOrderCreatedEmail({
      to: result.customer_email,
      customerName: result.customer_name,
      orderNumber: result.order_number,
      totalUsd: result.total_usd,
      totalVes: result.total_ves,
      shippingCompany: result.shipping_company,
      address: result.address,
      paymentMethod: result.payment_type === "efectivo_usd" ? "Efectivo en Tienda (USD Divisas)" : payment.payment_type,
      trackingUrl: `${baseUrl}/consultar-orden`,
      promoSavings: result.promo_savings,
      promoCampaignName: result.promo_campaign_name,
    }).catch((err) => ({
      success: false,
      error: err instanceof Error ? err.message : String(err),
    }));

    if (!emailRes.success) {
      console.error(`[CHECKOUT EMAIL ERROR] No se pudo entregar el correo de orden #${result.order_number} a ${result.customer_email}:`, emailRes.error);
    }

    return NextResponse.json(
      {
        success: true,
        order_number: result.order_number,
        total_usd: result.total_usd,
        promo_savings: result.promo_savings,
        promo_campaign_name: result.promo_campaign_name,
        message: "Orden creada exitosamente. Estamos verificando tu pago.",
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof PriceMismatchError) {
      return NextResponse.json(
        {
          error: err.message,
          code: "PRICE_MISMATCH",
          updated_pricing: err.updatedPricing,
          promo_state: err.promoState,
        },
        { status: 409 }
      );
    }
    const msg = err instanceof Error ? err.message : "Error al procesar el checkout";
    console.error("POST /api/store/checkout:", err);
    return NextResponse.json({ error: msg }, { status: 422 });
  }
}
