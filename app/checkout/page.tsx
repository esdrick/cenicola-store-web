"use client";

import { useState, useEffect, useMemo } from "react";
import Image from "next/image";
import SafeImage from "@/components/ui/SafeImage";
import { getOptimizedCloudinaryUrl } from "@/lib/cloudinary";
import Link from "next/link";
import { useRouter } from "next/navigation";
import StoreNavbar from "@/components/store/StoreNavbar";
import StoreFooter from "@/components/store/StoreFooter";
import SearchDrawer from "@/components/store/SearchDrawer";
import CartDrawer from "@/components/store/CartDrawer";
import StockIssueModal, { type AffectedStockItem } from "@/components/store/StockIssueModal";
import OrderSuccessView, { type OrderSuccessData } from "@/components/store/OrderSuccessView";
import {
  ArrowLeft,
  ShoppingBag,
  Lock,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Camera,
  Trash2,
  MessageCircle,
  Truck,
  Store,
  ExternalLink,
  Tag,
} from "lucide-react";
import { getWhatsAppUrl, isDivisasPaymentMethod } from "@/lib/whatsapp";
import { STORE_OFFICES, PICKUP_ESTIMATED_TIME, type StoreOfficeKey } from "@/lib/store-locations";
import { useCart } from "@/components/store/CartContext";
import { usePromo } from "@/components/promo/PromoContext";
import { useStorePause } from "@/components/store/StorePauseContext";
import { calculateCart, roundUpUsdTotal } from "@/lib/promo/pricing";

interface BankAccountInfo {
  id: string;
  payment_type: string;
  bank_name: string;
  account_name: string;
  id_number?: string;
  phone_number?: string;
  email?: string;
  account_num?: string;
  notes?: string;
}

export default function CheckoutPage() {
  const router = useRouter();
  const {
    cart,
    cartCount,
    isCartOpen,
    openCart,
    closeCart,
    removeFromCart: handleRemoveItem,
    clearCart,
    hasOutOfStock,
    hasInsufficientStock,
    removeOutOfStockItems,
    adjustQuantitiesToAvailableStock,
    getItemStockStatus,
    validateStock,
  } = useCart();
  const { promoState, setPromoState, setPaymentMethod } = usePromo();
  const { pauseState, setPauseState, refreshPauseState } = useStorePause();
  const [bcvRate, setBcvRate] = useState<number>(1);
  const [searchDrawerOpen, setSearchDrawerOpen] = useState(false);
  const [priceMismatchWarning, setPriceMismatchWarning] = useState("");

  // Auth State
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [authTab, setAuthTab] = useState<"login" | "register" | "forgot">("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authConfirmEmail, setAuthConfirmEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirmPassword, setAuthConfirmPassword] = useState("");
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [forgotPin, setForgotPin] = useState("");
  const [forgotNewPassword, setForgotNewPassword] = useState("");
  const [forgotCooldown, setForgotCooldown] = useState(0);
  const [lastFailedForgotEmail, setLastFailedForgotEmail] = useState<string | null>(null);
  const [showPinStep, setShowPinStep] = useState(false);
  const [pinCode, setPinCode] = useState("");
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [authError, setAuthError] = useState("");
  const [pinError, setPinError] = useState("");
  const [resendingPin, setResendingPin] = useState(false);
  const [resendPinSuccess, setResendPinSuccess] = useState("");
  const [pinCooldown, setPinCooldown] = useState(0);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Cooldown timer for PIN resend
  useEffect(() => {
    if (pinCooldown <= 0) {
      if (pinError && pinError.includes("esperar")) {
        setPinError("");
      }
      return;
    }
    const interval = setInterval(() => {
      setPinCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [pinCooldown, pinError]);

  // Cooldown timer for password recovery
  useEffect(() => {
    if (forgotCooldown <= 0) {
      if (authError && authError.includes("esperar")) {
        setAuthError("");
      }
      return;
    }
    const interval = setInterval(() => {
      setForgotCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [forgotCooldown, authError]);

  // Customer & Delivery Form Fields
  const [customerName, setCustomerName] = useState("");
  const [customerLastname, setCustomerLastname] = useState("");
  const [docType, setDocType] = useState("V");
  const [docNumber, setDocNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [savedUserAddress, setSavedUserAddress] = useState("");
  const [shippingCompany, setShippingCompany] = useState("MRW");
  const [customShippingCompany, setCustomShippingCompany] = useState("");
  const [notes, setNotes] = useState("");

  // Modalidad de Entrega (Envío vs Retiro en Tienda)
  const [deliveryMethod, setDeliveryMethod] = useState<"envio" | "retiro">("envio");
  const [selectedOffice, setSelectedOffice] = useState<StoreOfficeKey>("maracay");

  // Sync shippingCompany & address when delivery mode changes
  useEffect(() => {
    if (deliveryMethod === "retiro") {
      const office = STORE_OFFICES[selectedOffice];
      setShippingCompany(office.shippingCompanyValue);
      setAddress(office.address);
    } else {
      if (shippingCompany.startsWith("Retiro en Tienda")) {
        setShippingCompany("MRW");
      }
      if (selectedPaymentType.includes("Efectivo")) {
        setSelectedPaymentType("Pago Móvil");
      }
      setAddress(savedUserAddress);
    }
  }, [deliveryMethod, selectedOffice]);

  // Payment Form Fields
  const [selectedPaymentType, setSelectedPaymentType] = useState("Pago Móvil");
  const [reference, setReference] = useState("");
  const [zelleHolderName, setZelleHolderName] = useState("");
  const [paymentPhoto, setPaymentPhoto] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadError, setUploadError] = useState("");

  // Bank Info state
  const [bankAccounts, setBankAccounts] = useState<BankAccountInfo[]>([]);
  const [banksLoading, setBanksLoading] = useState(false);

  // Anti-bot security states
  const [hpField, setHpField] = useState("");
  const [formLoadedAt] = useState<number>(() => Date.now());

  // Checkout submitting state
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [completedOrderData, setCompletedOrderData] = useState<OrderSuccessData | null>(null);

  // Stock Issue Popup Modal State
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [hasAutoOpenedModal, setHasAutoOpenedModal] = useState(false);

  // Compute affected stock items
  const affectedStockItems: AffectedStockItem[] = useMemo(() => {
    if (!cart || cart.length === 0) return [];
    const items: AffectedStockItem[] = [];
    for (const item of cart) {
      const stockCheck = getItemStockStatus(item.variant_id);
      if (!stockCheck) continue;
      const isInactive =
        stockCheck.status === "inactive" ||
        stockCheck.status === "not_found";
      const isOutOfStock =
        isInactive ||
        stockCheck.status === "out_of_stock" ||
        stockCheck.available_stock <= 0;
      const isInsufficientStock = stockCheck.status === "insufficient_stock";

      if (isOutOfStock || isInsufficientStock) {
        items.push({
          variant_id: item.variant_id,
          name: item.name || stockCheck.name || "Prenda",
          size: item.size || stockCheck.size || "",
          color: item.color || stockCheck.color,
          photo: item.photo || stockCheck.photo,
          requested_quantity: item.quantity,
          available_stock: stockCheck.available_stock,
          is_out_of_stock: isOutOfStock,
          is_inactive: isInactive,
          is_insufficient_stock: isInsufficientStock,
        });
      }
    }
    return items;
  }, [cart, getItemStockStatus]);

  // Auto-sync stock modal state: open when stock issues appear, close when resolved
  useEffect(() => {
    if ((hasOutOfStock || hasInsufficientStock) && affectedStockItems.length > 0) {
      if (!hasAutoOpenedModal) {
        setStockModalOpen(true);
        setHasAutoOpenedModal(true);
      }
    } else {
      if (stockModalOpen) {
        setStockModalOpen(false);
      }
    }
  }, [hasOutOfStock, hasInsufficientStock, affectedStockItems.length, hasAutoOpenedModal, stockModalOpen]);

  // Check Auth & BCV Rate, Validate Stock, and Refresh Store Pause Status
  useEffect(() => {
    refreshPauseState();
    validateStock();

    // Check logged in customer session
    setAuthLoading(true);
    fetch("/api/store/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (data.authenticated && data.customer) {
          setIsAuthenticated(true);
          setCustomerName(data.customer.name || "");
          setCustomerLastname(data.customer.lastname || "");
          setDocType(data.customer.doc_type || "V");
          const docNum = data.customer.doc_number || "";
          setDocNumber(docNum.startsWith("TEMP-") ? "" : docNum);
          setPhone(data.customer.phone || "");
          setAddress(data.customer.address || "");
          setSavedUserAddress(data.customer.address || "");
          setAuthEmail(data.customer.email || "");
        } else {
          setIsAuthenticated(false);
        }
      })
      .catch(() => setIsAuthenticated(false))
      .finally(() => setAuthLoading(false));

    // Fetch Products & BCV rate
    fetch("/api/store/products")
      .then((res) => res.json())
      .then((data) => {
        if (data.bcv_rate) setBcvRate(data.bcv_rate);
      })
      .catch(() => null);

    // Fetch Bank accounts
    setBanksLoading(true);
    fetch("/api/store/banks")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setBankAccounts(data);
        } else if (data?.data && Array.isArray(data.data)) {
          setBankAccounts(data.data);
        }
      })
      .catch(() => null)
      .finally(() => setBanksLoading(false));
  }, [validateStock, refreshPauseState]);

  // Auth Submission (Login, Register or Forgot Password)
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setResendPinSuccess("");
    setAuthSubmitting(true);

    try {
      if (authTab === "forgot") {
        if (!authEmail.trim()) {
          throw new Error("Ingresa tu correo electrónico para recuperar tu clave.");
        }

        if (forgotStep === 1) {
          if (forgotCooldown > 0) return;
          if (lastFailedForgotEmail && lastFailedForgotEmail === authEmail.trim().toLowerCase()) return;

          const res = await fetch("/api/store/auth/forgot-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: authEmail.trim() }),
          });
          const data = await res.json();
          if (!res.ok) {
            setLastFailedForgotEmail(authEmail.trim().toLowerCase());
            if (data.secondsRemaining) {
              setForgotCooldown(data.secondsRemaining);
            }
            throw new Error(data.error || "Error al solicitar el código de recuperación.");
          }

          setForgotStep(2);
          setForgotCooldown(60);
          setLastFailedForgotEmail(null);
          setResendPinSuccess(data.devPin ? `Código generado (PIN: ${data.devPin})` : "Un código PIN de 6 dígitos ha sido enviado a tu correo.");
        } else {
          if (!forgotPin.trim() || forgotPin.trim().length !== 6) {
            throw new Error("Ingresa el código PIN de 6 dígitos que recibiste en tu correo.");
          }
          if (!forgotNewPassword || forgotNewPassword.trim().length < 8) {
            throw new Error("La nueva contraseña debe tener al menos 8 caracteres.");
          }

          const res = await fetch("/api/store/auth/reset-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: authEmail.trim(),
              pinCode: forgotPin.trim(),
              newPassword: forgotNewPassword.trim(),
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Error al restablecer la contraseña.");

          setAuthTab("login");
          setAuthPassword(forgotNewPassword.trim());
          setResendPinSuccess("¡Tu contraseña ha sido restablecida con éxito! Ya puedes iniciar sesión.");
          setForgotStep(1);
          setForgotPin("");
          setForgotNewPassword("");
        }
        return;
      }

      if (authTab === "login") {
        const res = await fetch("/api/store/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: authEmail, password: authPassword }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.requiresVerification || data.require_pin) {
            setShowPinStep(true);
            setPinCooldown(60);
            setAuthError("");
            setPinError("");
            setPinCode("");
            return;
          }
          throw new Error(data.error || "Error al iniciar sesión.");
        }

        if (data.requiresVerification || data.require_pin) {
          setShowPinStep(true);
          setPinCooldown(60);
          setAuthError("");
          setPinError("");
          setPinCode("");
          return;
        }

        setIsAuthenticated(true);
        if (data.customer) {
          setCustomerName(data.customer.name || "");
          setCustomerLastname(data.customer.lastname || "");
          setDocType(data.customer.doc_type || "V");
          const loginDocNum = data.customer.doc_number || "";
          setDocNumber(loginDocNum.startsWith("TEMP-") ? "" : loginDocNum);
          setPhone(data.customer.phone || "");
          setAddress(data.customer.address || "");
          setSavedUserAddress(data.customer.address || "");
        }
      } else {
        // Register step 1 -> check email & password confirmation
        if (authEmail.trim().toLowerCase() !== authConfirmEmail.trim().toLowerCase()) {
          throw new Error("Los correos electrónicos ingresados no coinciden.");
        }

        if (authPassword !== authConfirmPassword) {
          throw new Error("Las contraseñas ingresadas no coinciden.");
        }

        // Register step 1 -> trigger PIN verification
        const res = await fetch("/api/store/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: customerName,
            lastname: customerLastname,
            doc_type: docType,
            doc_number: docNumber,
            phone,
            email: authEmail,
            password: authPassword,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error al registrar cuenta.");

        if (data.requiresVerification || data.require_pin) {
          setShowPinStep(true);
          setPinCooldown(60);
          setAuthError("");
          setPinError("");
          setPinCode("");
        } else {
          setIsAuthenticated(true);
        }
      }
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : "Ocurrió un error.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  // Confirm PIN Code Submission
  const handleVerifyPinSubmit = async () => {
    setPinError("");
    setPinSubmitting(true);

    try {
      const res = await fetch("/api/store/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: authEmail, pin_code: pinCode.trim() }),
      });
      const data = await res.json().catch(() => ({ error: "Error de respuesta del servidor al verificar PIN." }));
      if (!res.ok) throw new Error(data.error || "Código PIN inválido.");

      setShowPinStep(false);
      setIsAuthenticated(true);
      if (data.customer) {
        setCustomerName(data.customer.name || "");
        setCustomerLastname(data.customer.lastname || "");
        setDocType(data.customer.doc_type || "V");
        const pinDocNum = data.customer.doc_number || "";
        setDocNumber(pinDocNum.startsWith("TEMP-") ? "" : pinDocNum);
        setPhone(data.customer.phone || "");
      }
    } catch (err: unknown) {
      setPinError(err instanceof Error ? err.message : "Error al verificar el código PIN.");
    } finally {
      setPinSubmitting(false);
    }
  };

  const handleResendPin = async () => {
    if (!authEmail || pinCooldown > 0) return;
    setResendingPin(true);
    setResendPinSuccess("");
    setPinError("");

    try {
      const res = await fetch("/api/store/auth/resend-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: authEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPinError(data.error || "Error al reenviar el código PIN");
        if (data.secondsRemaining) {
          setPinCooldown(data.secondsRemaining);
        }
      } else {
        setPinCooldown(60);
        setResendPinSuccess(data.message || "Un nuevo código PIN ha sido enviado a tu correo");
        setPinCode("");
      }
    } catch {
      setPinError("Error de conexión al reenviar PIN");
    } finally {
      setResendingPin(false);
    }
  };

  const handleResendForgotPin = async () => {
    if (!authEmail.trim() || forgotCooldown > 0) return;
    setAuthSubmitting(true);
    setAuthError("");
    setResendPinSuccess("");
    try {
      const res = await fetch("/api/store/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: authEmail.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Error al reenviar código.");
        if (data.secondsRemaining) setForgotCooldown(data.secondsRemaining);
      } else {
        setForgotCooldown(60);
        setResendPinSuccess(data.devPin ? `Código generado (PIN: ${data.devPin})` : "Un nuevo código PIN ha sido enviado a tu correo.");
        setForgotPin("");
      }
    } catch {
      setAuthError("Error de conexión al reenviar código.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  // Upload Payment Receipt Photo
  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingPhoto(true);
    setUploadError("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/store/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al subir la imagen.");

      setPaymentPhoto(data.url);
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : "No se pudo subir la foto.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  // Determine if selected payment method uses Divisas discount
  const isDivisasPayment = isDivisasPaymentMethod(selectedPaymentType);
  const promoPaymentMethod = isDivisasPayment ? "divisa" : "bcv";

  // Sync checkout payment method selection with global promo paymentMethod preference
  useEffect(() => {
    setPaymentMethod(promoPaymentMethod);
  }, [promoPaymentMethod, setPaymentMethod]);

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  // Determine stock status per item first
  const cartWithStock = cart.map((item) => {
    const stockStatus = getItemStockStatus(item.variant_id);
    const isUnavailable =
      stockStatus?.status === "inactive" ||
      stockStatus?.status === "not_found";
    const isOutOfStock =
      isUnavailable ||
      stockStatus?.status === "out_of_stock" ||
      (stockStatus ? stockStatus.available_stock <= 0 : false);
    const isInsufficientStock =
      stockStatus?.status === "insufficient_stock" ||
      (stockStatus && !isOutOfStock ? item.quantity > stockStatus.available_stock : false);
    return { item, stockStatus, isUnavailable, isOutOfStock, isInsufficientStock };
  });

  const inStockEntries = cartWithStock.filter((x) => !x.isOutOfStock);

  // Compute cart pricing via single source of truth engine (calculateCart)
  const pricingResult = calculateCart(
    inStockEntries.map(({ item }) => ({
      variantId: item.variant_id,
      productId: item.product_id,
      productType: item.product_type,
      quantity: item.quantity,
      priceBcv: item.price_usd,
      priceDivisa: item.price_divisas_usd,
      priceBundleBcv: item.price_bundle_usd,
      priceBundleDivisa: item.price_bundle_divisas_usd,
      priceMayorBcv: item.price_mayor_usd,
      priceMayorDivisa: item.price_mayor_divisas_usd,
    })),
    promoState,
    promoPaymentMethod
  );

  const calcLineByVariant = new Map(pricingResult.items.map((l) => [l.variantId, l]));

  const cartWithTiers = cartWithStock.map(({ item, stockStatus, isUnavailable, isOutOfStock, isInsufficientStock }) => {
    const calcLine = calcLineByVariant.get(item.variant_id);
    const fallbackUnit =
      isDivisasPayment && item.price_divisas_usd && item.price_divisas_usd > 0
        ? item.price_divisas_usd
        : item.price_usd;
    const originalUnitPrice = calcLine ? calcLine.originalUnitPrice : fallbackUnit;
    const effectiveUnitPrice = calcLine ? calcLine.finalUnitPrice : fallbackUnit;
    const originalSubtotalUsd = calcLine ? calcLine.originalSubtotal : originalUnitPrice * item.quantity;
    const subtotalUsd = calcLine ? calcLine.finalSubtotal : effectiveUnitPrice * item.quantity;
    const legacyTier: "detal" | "paquete" | "docena" =
      totalCartCount >= 6 ? "docena" : totalCartCount >= 3 ? "paquete" : "detal";

    return {
      ...item,
      originalUnitPrice,
      effectiveUnitPrice,
      originalSubtotalUsd,
      subtotalUsd,
      hasPromo: Boolean(calcLine?.hasPromo),
      promoGroupName: calcLine?.promoGroupName ?? null,
      promoTier: calcLine?.promoTier ?? null,
      tierInfo: {
        tier: legacyTier,
        badgeLabel: legacyTier === "docena" ? "Mayor" : legacyTier === "paquete" ? "Paquete" : undefined,
      },
      stockStatus,
      isUnavailable,
      isOutOfStock,
      isInsufficientStock,
    };
  });

  const hasAnyUnavailable = cartWithTiers.some((i) => i.isUnavailable);
  const hasAnySoldOut = cartWithTiers.some((i) => i.isOutOfStock && !i.isUnavailable);
  const validCartItems = cartWithTiers.filter((i) => !i.isOutOfStock);
  const totalUsd = roundUpUsdTotal(pricingResult.total);
  const totalVes = totalUsd * bcvRate;
  const promoSavings = pricingResult.totalSavings;
  const promoCampaignName = promoSavings > 0 ? promoState.campaignName || promoState.badgeText : undefined;

  // Breakdown metrics for customer transparency (matches HEAD line 605)
  const totalRegularBcvUsd = validCartItems.reduce((sum, i) => sum + i.price_usd * i.quantity, 0);
  const totalDivisasDiscountUsd = isDivisasPayment
    ? validCartItems.reduce((sum, i) => {
        const divPrice =
          i.price_divisas_usd && i.price_divisas_usd > 0 ? i.price_divisas_usd : i.price_usd;
        return sum + Math.max(0, i.price_usd - divPrice) * i.quantity;
      }, 0)
    : 0;
  const totalVolumeDiscountUsd = Math.max(
    0,
    parseFloat((totalRegularBcvUsd - totalDivisasDiscountUsd - totalUsd).toFixed(2))
  );

  // Selected Bank account info list (matches selected payment method)
  const matchingBankAccounts = bankAccounts.filter((b) => {
    const pType = b.payment_type.toLowerCase();
    const sel = selectedPaymentType.toLowerCase();
    if (sel.includes("pago móvil") || sel.includes("pago movil")) return pType === "pago_movil";
    if (sel.includes("zelle")) return pType === "zelle";
    if (sel.includes("transferencia")) return pType === "transferencia";
    if (sel.includes("usdt") || sel.includes("binance")) return pType === "usdt";
    if (sel.includes("panama") || sel.includes("panamá")) return pType === "banesco_panama" || pType === "panama";
    return pType === sel;
  });

  // Direct Web Checkout Submit
  const handleDirectWebCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (promoState.isPreview) {
      setOrderError("No disponible en vista previa.");
      return;
    }

    if (!isAuthenticated) {
      setOrderError("Por favor inicia sesión o regístrate para completar tu pedido.");
      return;
    }

    if (hasOutOfStock || hasInsufficientStock) {
      setStockModalOpen(true);
      return;
    }

    const isCashPayment = selectedPaymentType.toLowerCase().includes("efectivo");
    const effectiveAddress = deliveryMethod === "retiro" ? STORE_OFFICES[selectedOffice].address : address;
    const finalShippingAgency =
      deliveryMethod === "retiro"
        ? STORE_OFFICES[selectedOffice].shippingCompanyValue
        : shippingCompany === "Otra"
        ? customShippingCompany || "Otra"
        : shippingCompany;

    const isZellePayment = selectedPaymentType.toLowerCase().includes("zelle");

    if (!customerName || !customerLastname || !docNumber || !phone || !effectiveAddress) {
      setOrderError("Por favor completa todos los datos obligatorios de contacto.");
      return;
    }

    if (!isCashPayment) {
      const cleanRef = reference.trim();
      if (!cleanRef) {
        setOrderError("Por favor ingresa el número de referencia del pago realizado.");
        return;
      }
      if (isZellePayment) {
        if (cleanRef.length < 6 || cleanRef.length > 20) {
          setOrderError("El número de referencia de Zelle debe tener entre 6 y 20 caracteres.");
          return;
        }
      } else {
        if (cleanRef.length !== 8) {
          setOrderError("El número de referencia debe tener exactamente los últimos 8 dígitos.");
          return;
        }
      }
    }

    if (isZellePayment && (!zelleHolderName || zelleHolderName.trim().length < 3)) {
      setOrderError("Por favor ingresa el nombre y apellido del titular de la cuenta Zelle.");
      return;
    }

    if (pauseState.isEffectivelyPaused) {
      setOrderError("Las compras en línea están pausadas temporalmente.");
      return;
    }

    if (!isCashPayment && !paymentPhoto) {
      setOrderError("Por favor adjunta la foto o captura del comprobante de pago.");
      return;
    }

    setIsSubmittingOrder(true);
    setOrderError("");
    setPriceMismatchWarning("");

    const effectiveRef = isCashPayment
      ? "EFECTIVO EN TIENDA"
      : isZellePayment && zelleHolderName.trim()
      ? `${reference.trim()} (Titular: ${zelleHolderName.trim()})`
      : reference.trim();

    try {
      const res = await fetch("/api/store/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: customerName,
          customer_lastname: customerLastname,
          doc_type: docType,
          doc_number: docNumber,
          customer_phone: phone,
          customer_email: authEmail,
          address: effectiveAddress,
          shipping_company: finalShippingAgency,
          notes,
          expected_total: totalUsd,
          payment: {
            payment_type: selectedPaymentType,
            reference: reference.trim(),
            zelle_holder: isZellePayment ? zelleHolderName.trim() : undefined,
            payment_photo: paymentPhoto,
          },
          items: validCartItems.map((i) => ({
            variant_id: i.variant_id,
            quantity: i.quantity,
            price_usd: i.effectiveUnitPrice,
          })),
          hp_field: hpField,
          form_loaded_at: formLoadedAt,
        }),
      });

      const data = await res.json();
      if (res.status === 503 && data.code === "STORE_PAUSED") {
        if (data.pause_state) {
          setPauseState(data.pause_state);
        } else {
          void refreshPauseState();
        }
        setOrderError(data.error || "Las compras en línea están pausadas temporalmente.");
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }

      if (res.status === 409 && data.code === "PRICE_MISMATCH") {
        if (data.promo_state) {
          setPromoState(data.promo_state);
        }
        setPriceMismatchWarning(
          data.error ||
            "La promoción terminó o cambió. Actualizamos tus precios: revisa el total antes de confirmar"
        );
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }

      if (!res.ok) throw new Error(data.error || "No se pudo procesar la orden.");

      setCompletedOrderData({
        orderNumber: data.order_number,
        customerName: `${customerName} ${customerLastname}`.trim(),
        customerEmail: authEmail,
        paymentMethod: selectedPaymentType,
        reference: effectiveRef,
        shippingCompany: finalShippingAgency,
        address: effectiveAddress,
        totalUsd: data.total_usd ?? totalUsd,
        totalVes: isDivisasPayment ? undefined : (data.total_usd ?? totalUsd) * bcvRate,
        bcvRate: bcvRate,
        promoSavings: data.promo_savings ?? promoSavings,
        promoCampaignName: data.promo_campaign_name ?? promoCampaignName,
        items: validCartItems.map((i) => ({
          name: i.name,
          size: i.size,
          color: i.color,
          quantity: i.quantity,
          unitPrice: i.effectiveUnitPrice,
          subtotalUsd: i.subtotalUsd,
          photo: i.photo,
        })),
      });

      // Clear local cart
      clearCart();
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (err: unknown) {
      setOrderError(err instanceof Error ? err.message : "Error al procesar el pedido.");
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  // WhatsApp Order Submission
  const handleSendWhatsApp = () => {
    if (promoState.isPreview || pauseState.isEffectivelyPaused) return;

    if (hasOutOfStock || hasInsufficientStock) {
      setStockModalOpen(true);
      return;
    }

    if (!customerName || !phone) {
      alert("Ingresa tu Nombre y Teléfono antes de enviar por WhatsApp.");
      return;
    }

    const isZellePayment = selectedPaymentType.toLowerCase().includes("zelle");
    if (isZellePayment && (!zelleHolderName || zelleHolderName.trim().length < 3)) {
      alert("Por favor ingresa el nombre y apellido del titular de la cuenta Zelle antes de enviar.");
      return;
    }

    const finalShippingAgency =
      deliveryMethod === "retiro"
        ? STORE_OFFICES[selectedOffice].shippingCompanyValue
        : shippingCompany === "Otra"
        ? customShippingCompany || "Otra"
        : shippingCompany;

    const effectiveAddress = deliveryMethod === "retiro" ? STORE_OFFICES[selectedOffice].address : address;

    const effectiveRef = selectedPaymentType.toLowerCase().includes("efectivo")
      ? "EFECTIVO EN TIENDA"
      : isZellePayment && zelleHolderName.trim()
      ? `${reference.trim()} (Titular: ${zelleHolderName.trim()})`
      : reference;

    const payload = {
      customerName: `${customerName} ${customerLastname}`.trim(),
      customerPhone: phone,
      docNumber: `${docType}-${docNumber}`,
      address: `${finalShippingAgency}: ${effectiveAddress}`,
      paymentMethod: selectedPaymentType,
      reference: effectiveRef,
      notes,
      bcvRate,
      items: validCartItems.map((i) => ({
        variant_id: i.variant_id,
        product_name: i.name,
        size: i.size,
        color: i.color,
        quantity: i.quantity,
        unit_price_usd: i.effectiveUnitPrice,
        tier: i.tierInfo.tier,
        subtotal_usd: i.subtotalUsd,
      })),
      totalUsd,
      totalVes,
      promoSavings,
      promoCampaignName,
    };

    const waUrl = getWhatsAppUrl(payload, "584128373528");
    window.open(waUrl, "_blank");
  };

  return (
    <div className="min-h-screen bg-white flex flex-col font-sans text-slate-900 selection:bg-black selection:text-white">
      <StoreNavbar
        cartCount={cartCount}
        onOpenSearch={() => setSearchDrawerOpen(true)}
        onOpenCart={openCart}
      />

      {completedOrderData ? (
        <main className="flex-1 bg-white">
          <OrderSuccessView
            orderData={completedOrderData}
            onGoToOrders={() =>
              router.push(`/cuenta?success=order_created&order=${completedOrderData.orderNumber}`)
            }
            onContinueShopping={() => router.push("/catalogo")}
          />
        </main>
      ) : pauseState.isEffectivelyPaused ? (
        <main className="flex-1 flex flex-col items-center justify-center min-h-[60vh] px-4 sm:px-8 py-16 bg-white">
          <div className="max-w-xl w-full border border-black/15 bg-neutral-950 text-white p-8 sm:p-12 space-y-6 text-left">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.22em] text-neutral-300 font-medium">
                <span className="w-1.5 h-1.5 bg-white inline-block shrink-0" />
                TIENDA ONLINE
              </span>
              {pauseState.periodLabel && (
                <span className="border border-white/30 px-2.5 py-0.5 text-[10px] uppercase tracking-[0.18em] text-white font-medium">
                  {pauseState.periodLabel}
                </span>
              )}
            </div>

            <h1 className="font-sans text-2xl sm:text-3xl font-normal uppercase tracking-tight leading-none text-white">
              {pauseState.title}
            </h1>

            <p className="text-xs sm:text-sm text-neutral-300 font-normal leading-relaxed">
              {pauseState.message}
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <Link
                href="/catalogo"
                className="bg-white text-black px-6 py-3.5 text-[11px] font-normal uppercase tracking-widest hover:bg-neutral-200 transition-colors text-center"
              >
                EXPLORAR CATÁLOGO
              </Link>
              <Link
                href="/cuenta"
                className="border border-white/30 text-white px-6 py-3.5 text-[11px] font-normal uppercase tracking-widest hover:border-white transition-colors text-center"
              >
                VER MIS PEDIDOS
              </Link>
            </div>
          </div>
        </main>
      ) : cart.length === 0 ? (
        <main className="flex-1 flex flex-col items-center justify-center min-h-[50vh] text-center space-y-3 py-16 px-4">
          <ShoppingBag className="w-8 h-8 text-slate-300 stroke-[1.2]" />
          <h1 className="text-xs font-normal uppercase tracking-widest text-black">
            TU CARRITO ESTÁ VACÍO
          </h1>
          <p className="text-[11px] text-slate-400 max-w-xs font-normal leading-relaxed">
            Explora las prendas de la colección y añádelas al carrito.
          </p>
          <Link
            href="/catalogo"
            className="mt-3 inline-block bg-black text-white px-6 py-3 text-[11px] font-normal uppercase tracking-widest hover:bg-slate-800 transition-colors"
          >
            VER COLECCIÓN
          </Link>
        </main>
      ) : (
        <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-5 pb-12">
        {/* Header Navigation */}
        <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-2.5">
          <Link
            href="/catalogo"
            className="inline-flex items-center gap-1 text-[11px] font-normal uppercase tracking-wider text-black hover:opacity-60 transition-opacity"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver a la colección</span>
          </Link>

          <span className="text-[10px] text-slate-400 uppercase tracking-widest font-normal">
            TIENDA / FINALIZAR PEDIDO
          </span>
        </div>

        <form onSubmit={handleDirectWebCheckout} className="max-w-4xl mx-auto space-y-6">
          {/* SECTION 1: RESUMEN DE TU PEDIDO */}
          <section className="border border-slate-200 p-6 sm:p-8 space-y-6 bg-white rounded-xs">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <h2 className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-black">
                1. RESUMEN DE TU PEDIDO ({cartCount} PRENDAS)
              </h2>
              <button
                type="button"
                onClick={openCart}
                className="text-[11px] text-slate-500 hover:text-black underline uppercase tracking-wider cursor-pointer"
              >
                EDITAR
              </button>
            </div>

            {/* Price Mismatch Warning Banner (Promo ended or changed mid-checkout) */}
            {priceMismatchWarning && (
              <div
                role="alert"
                className="p-4 bg-amber-50 border border-amber-300 text-amber-950 text-xs rounded-xs flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <p className="font-semibold leading-relaxed">{priceMismatchWarning}</p>
              </div>
            )}

            {/* Single Volume/Promo Progress Bar in Checkout (based on totalCartCount) */}
            {cart.length > 0 && !hasOutOfStock && (() => {
              const hasPromoItems = promoState.discountsLive && pricingResult.groupSummaries.length > 0;
              const targetQty = totalCartCount < 3 ? 3 : 6;
              const progressPct = Math.min(100, Math.round((totalCartCount / targetQty) * 100));

              if (hasPromoItems) {
                return (
                  <div
                    className="p-3.5 border rounded-xs space-y-1.5"
                    style={{
                      backgroundColor: "var(--promo-surface)",
                      borderColor: "var(--promo-border)",
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span
                        className="font-bold uppercase tracking-wider"
                        style={{ color: "var(--promo-accent-text)" }}
                      >
                        {promoState.badgeText} ({totalCartCount}{" "}
                        {totalCartCount === 1 ? "pieza" : "piezas"})
                      </span>
                      <span
                        className="font-semibold"
                        style={{ color: "var(--promo-accent-text)" }}
                      >
                        {totalCartCount < 3
                          ? `Agrega ${3 - totalCartCount} ${
                              3 - totalCartCount === 1 ? "prenda más" : "prendas más"
                            } para precio Paquete / 3+`
                          : totalCartCount < 6
                          ? `Paquete 3+ activo · Agrega ${6 - totalCartCount} más para Mayor 6+`
                          : "¡Precio al Mayor 6+ desbloqueado!"}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-black/10 rounded-full overflow-hidden">
                      <div
                        className="h-full transition-all duration-200 rounded-full"
                        style={{
                          width: `${progressPct}%`,
                          backgroundColor: "var(--promo-accent-text)",
                        }}
                      />
                    </div>
                  </div>
                );
              }

              return (
                <div className="bg-slate-50 border border-slate-200 p-3 text-xs text-black flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 rounded-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold uppercase tracking-wider text-[11px] text-black">
                      {totalCartCount >= 6
                        ? "🔥 Descuento al Mayor Aplicado"
                        : totalCartCount >= 3
                        ? "✨ Descuento por Paquete Aplicado"
                        : "ℹ️ Precios Detal"}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 uppercase tracking-wider">
                    {totalCartCount < 3
                      ? `Agrega ${3 - totalCartCount} prenda(s) más para activar Precio Paquete`
                      : totalCartCount < 6
                      ? `Agrega ${6 - totalCartCount} prenda(s) más para activar Precio al Mayor`
                      : "Precios de mayor aplicados en todas tus prendas"}
                  </span>
                </div>
              );
            })()}

            {/* Stock Issue Alert Banners */}
            {hasOutOfStock && (
              <div className="bg-slate-50 border border-slate-200 p-4 rounded-xs text-xs space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-black">
                  Prendas no disponibles
                </p>
                <p className="text-slate-500 text-xs leading-relaxed">
                  {hasAnyUnavailable && !hasAnySoldOut
                    ? "Uno o más artículos seleccionados ya no están disponibles. Elimínalos de tu pedido para poder proceder al pago."
                    : hasAnyUnavailable && hasAnySoldOut
                    ? "Uno o más artículos seleccionados están agotados o ya no están disponibles. Elimínalos de tu pedido para poder proceder al pago."
                    : "Uno o más artículos seleccionados se han agotado. Elimínalos de tu pedido para poder proceder al pago."}
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={removeOutOfStockItems}
                    className="text-[10px] uppercase tracking-widest font-semibold text-black underline hover:opacity-60 transition-opacity cursor-pointer"
                  >
                    {hasAnyUnavailable ? "Eliminar prendas no disponibles" : "Eliminar prendas agotadas"}
                  </button>
                  <span className="text-slate-300">•</span>
                  <button
                    type="button"
                    onClick={openCart}
                    className="text-[10px] uppercase tracking-widest font-medium text-slate-500 hover:text-black transition-colors cursor-pointer"
                  >
                    Modificar cesta
                  </button>
                </div>
              </div>
            )}

            {hasInsufficientStock && !hasOutOfStock && (
              <div className="bg-slate-50 border border-slate-200 p-4 rounded-xs text-xs space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-black">
                  Stock limitado disponible
                </p>
                <p className="text-slate-500 text-xs leading-relaxed">
                  Algunas cantidades superan las unidades disponibles actualmente.
                </p>
                <button
                  type="button"
                  onClick={adjustQuantitiesToAvailableStock}
                  className="mt-1 text-[10px] uppercase tracking-widest font-semibold text-black underline hover:opacity-60 transition-opacity cursor-pointer inline-block"
                >
                  Ajustar cantidades al máximo
                </button>
              </div>
            )}

            {/* Itemized List */}
            <div className="divide-y divide-slate-100">
              {cartWithTiers.map((item) => {
                const isUnavailable = item.isUnavailable;
                const isOutOfStock = item.isOutOfStock;
                const isInsufficientStock = item.isInsufficientStock;
                const availableStock = item.stockStatus ? item.stockStatus.available_stock : item.stock_online;

                return (
                  <div
                    key={item.variant_id}
                    className={`py-3.5 flex items-center justify-between gap-4 text-xs transition-all ${
                      isOutOfStock ? "opacity-50" : ""
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative w-14 aspect-[3/4] bg-slate-100 shrink-0 overflow-hidden border border-slate-200 rounded-xs">
                        <SafeImage
                          src={getOptimizedCloudinaryUrl(item.photo, 400)}
                          alt={item.name}
                          fill
                          sizes="60px"
                          cloudinaryWidth={400}
                          loading="lazy"
                          className={`object-cover ${isOutOfStock ? "grayscale contrast-75" : ""}`}
                        />
                        {isOutOfStock && (
                          <div className="absolute inset-x-0 bottom-0 bg-black/85 text-white text-[7.5px] font-medium tracking-widest text-center py-0.5 uppercase">
                            {isUnavailable ? "NO DISPONIBLE" : "AGOTADO"}
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <p className={`font-semibold uppercase tracking-wider line-clamp-1 ${isOutOfStock ? "text-slate-400 line-through" : "text-black"}`}>
                          {item.name}
                        </p>
                        <p className="text-[10px] text-slate-500 uppercase">
                          TALLA: <span className="font-semibold text-black">{item.size}</span>
                          {item.color && ` | COLOR: ${item.color}`}
                        </p>

                        {isOutOfStock ? (
                          <div className="flex items-center gap-2 pt-0.5">
                            <span className="text-[10px] font-normal text-slate-400 uppercase tracking-wider">
                              {isUnavailable
                                ? "Este producto ya no está disponible"
                                : "Agotado temporalmente"}
                            </span>
                            <span className="text-slate-300">•</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item.variant_id)}
                              className="text-[10px] text-slate-500 hover:text-black underline uppercase tracking-wider cursor-pointer font-normal"
                            >
                              Eliminar
                            </button>
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-600 font-normal flex items-center gap-1.5 flex-wrap">
                            <span>Cantidad: <strong className="text-black">{item.quantity}</strong></span>
                            <span>x</span>
                            <span
                              key={`co-unit-${item.variant_id}-${item.effectiveUnitPrice}-${promoPaymentMethod}`}
                              className="font-bold promo-price-animate"
                              style={item.hasPromo ? { color: "var(--promo-accent-text)" } : { color: "#000000" }}
                            >
                              ${item.effectiveUnitPrice.toFixed(2)} c/u
                            </span>
                            {item.hasPromo ? (
                              <>
                                <span className="text-slate-400 line-through text-[9px]">
                                  ${item.originalUnitPrice.toFixed(2)}
                                </span>
                                {item.promoTier && (
                                  <span
                                    className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 uppercase tracking-wider rounded-xs"
                                    style={{
                                      backgroundColor: "var(--promo-badge-bg)",
                                      color: "var(--promo-badge-fg)",
                                    }}
                                  >
                                    <Tag className="w-2.5 h-2.5" />
                                    {promoState.badgeText} {item.promoTier}+
                                  </span>
                                )}
                              </>
                            ) : (
                              <>
                                {item.effectiveUnitPrice < item.price_usd && (
                                  <span className="text-slate-400 line-through text-[9px]">
                                    ${item.price_usd.toFixed(2)}
                                  </span>
                                )}
                                {item.tierInfo.tier !== "detal" && (
                                  <span className="text-[9px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 uppercase tracking-wider rounded-xs">
                                    {item.tierInfo.badgeLabel}
                                  </span>
                                )}
                              </>
                            )}
                            {isInsufficientStock && (
                              <span className="text-[9px] font-normal text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.2 uppercase tracking-wider rounded-xs">
                                Solo {availableStock} disp.
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-0.5">
                      {isOutOfStock ? (
                        <span className="text-xs font-normal text-slate-400 uppercase tracking-wider block">
                          Sin stock
                        </span>
                      ) : (
                        <>
                          <span
                            key={`co-sub-${item.variant_id}-${item.subtotalUsd}-${promoPaymentMethod}`}
                            className="font-bold text-sm block promo-price-animate"
                            style={item.hasPromo ? { color: "var(--promo-accent-text)" } : { color: "#000000" }}
                          >
                            ${item.subtotalUsd.toFixed(2)}
                          </span>
                          {item.hasPromo ? (
                            <span className="text-[10px] text-slate-400 line-through block">
                              ${item.originalSubtotalUsd.toFixed(2)}
                            </span>
                          ) : (
                            item.effectiveUnitPrice < item.price_usd && (
                              <span className="text-[10px] text-slate-400 line-through block">
                                ${(item.price_usd * item.quantity).toFixed(2)}
                              </span>
                            )
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Price Totals & Detailed Discount Breakdown (USD & VES) */}
            <div className="pt-4 border-t border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal ({totalCartCount} prendas):</span>
                <span>${pricingResult.subtotalOriginal.toFixed(2)}</span>
              </div>

              {totalVolumeDiscountUsd > 0 && promoSavings === 0 && (
                <div className="flex justify-between items-center text-emerald-800 font-normal bg-emerald-50 p-2.5 border border-emerald-200 uppercase tracking-wider text-[11px] rounded-xs">
                  <span className="font-semibold">DESCUENTO PAQUETE / MAYOR APLICADO:</span>
                  <span className="font-bold">-${totalVolumeDiscountUsd.toFixed(2)}</span>
                </div>
              )}

              {isDivisasPayment && totalDivisasDiscountUsd > 0 && promoSavings === 0 && (
                <div className="flex justify-between items-center text-emerald-800 font-normal bg-emerald-50 p-2.5 border border-emerald-200 uppercase tracking-wider text-[11px] rounded-xs">
                  <span className="font-semibold">DESCUENTO PAGO EN DIVISAS APLICADO:</span>
                  <span className="font-bold">-${totalDivisasDiscountUsd.toFixed(2)}</span>
                </div>
              )}

              {promoSavings > 0 && (
                <div
                  className="flex justify-between items-center p-2.5 border uppercase tracking-wider text-[11px] rounded-xs font-semibold"
                  style={{
                    backgroundColor: "var(--promo-surface)",
                    borderColor: "var(--promo-border)",
                    color: "var(--promo-accent-text)",
                  }}
                >
                  <span>Ahorro {promoCampaignName}:</span>
                  <span className="font-mono font-bold">−${promoSavings.toFixed(2)}</span>
                </div>
              )}

              <div className="flex justify-between items-baseline pt-2 border-t border-slate-200 text-black">
                <span className="font-bold uppercase tracking-wider text-sm">TOTAL A PAGAR:</span>
                <div className="text-right">
                  <span
                    key={`co-total-${totalUsd}-${promoPaymentMethod}`}
                    className="font-extrabold text-2xl tracking-tight block promo-price-animate"
                  >
                    ${totalUsd.toFixed(2)}
                  </span>
                  {!isDivisasPayment && (
                    <span className="text-xs text-slate-500 font-mono block">
                      (Bs. {totalVes.toFixed(2)} a Tasa BCV: {bcvRate.toFixed(2)})
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 2: DATOS DE ENVÍO Y CONTACTO / AUTENTICACIÓN */}
          <section className="border border-slate-200 p-6 sm:p-8 space-y-6 bg-white rounded-xs">
            <div className="pb-3 border-b border-slate-200 flex justify-between items-center">
              <h2 className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-black">
                2. DATOS DE ENVÍO Y CONTACTO
              </h2>
              {isAuthenticated && (
                <span className="text-[10px] bg-slate-100 text-black font-semibold px-2 py-0.5 rounded-xs uppercase tracking-wider border border-slate-200">
                  Sesión Iniciada
                </span>
              )}
            </div>

            {authLoading ? (
              <div className="py-4 space-y-3">
                <div className="h-9 w-full bg-slate-100 animate-pulse" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="h-9 w-full bg-slate-100 animate-pulse" />
                  <div className="h-9 w-full bg-slate-100 animate-pulse" />
                </div>
                <div className="h-10 w-full bg-slate-100 animate-pulse" />
              </div>
            ) : showPinStep ? (
              /* PIN CODE VERIFICATION FORM - CENTERED ELEGANT CARD */
              <div className="bg-slate-50 p-5 border border-slate-200 rounded-xs space-y-4 my-2">
                <div className="text-center space-y-1">
                  <KeyRound className="w-6 h-6 text-black mx-auto" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-black">
                    Verificación por Código PIN
                  </h3>
                  <p className="text-xs text-slate-600">
                    Ingresa el código PIN de 6 dígitos enviado a <strong className="text-black font-mono">{authEmail}</strong>:
                  </p>
                </div>

                {pinError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xs text-center font-medium">
                    {pinError.includes("esperar") && pinCooldown > 0
                      ? `Debes esperar ${pinCooldown}s antes de solicitar otro código.`
                      : pinError}
                  </div>
                )}

                {resendPinSuccess && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xs text-center font-medium">
                    {resendPinSuccess}
                  </div>
                )}

                <div>
                  <input
                    type="text"
                    maxLength={6}
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ""))}
                    className="w-full text-center border border-slate-300 focus:border-black p-3 text-lg font-mono font-bold tracking-[0.5em] text-black focus:outline-none bg-white rounded-xs"
                    placeholder="123456"
                    required
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPinStep(false)}
                    className="w-1/2 border border-slate-300 bg-white text-black text-xs font-semibold uppercase tracking-wider py-3 rounded-xs hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Atrás
                  </button>
                  <button
                    type="button"
                    onClick={handleVerifyPinSubmit}
                    disabled={pinSubmitting}
                    className="w-1/2 bg-black text-white text-xs font-semibold uppercase tracking-wider py-3 rounded-xs hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {pinSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Confirmar Código"}
                  </button>
                </div>

                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={handleResendPin}
                    disabled={resendingPin || pinCooldown > 0}
                    className="text-[11px] text-slate-500 hover:text-black font-semibold uppercase tracking-wider underline transition-colors cursor-pointer disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                  >
                    {resendingPin
                      ? "Reenviando Código..."
                      : pinCooldown > 0
                      ? `Reenviar código en ${pinCooldown}s`
                      : "¿No recibiste el PIN? Reenviar Código"}
                  </button>
                </div>
              </div>
            ) : !isAuthenticated ? (
              /* LOGIN / REGISTER TABS - CLEAN MINIMALIST WHITE */
              <div className="space-y-4 pt-1">
                <div className="flex items-center gap-2 text-slate-700 text-xs font-medium uppercase tracking-wider">
                  <Lock className="w-4 h-4 text-slate-400" />
                  <span>Inicia Sesión o Regístrate para Completar el Pedido</span>
                </div>

                {authError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xs">
                    {authError.includes("ya se encuentra registrado") ? (
                      <p className="leading-relaxed">
                        Este correo electrónico ya se encuentra registrado.{" "}
                        <button
                          type="button"
                          onClick={() => { setAuthTab("login"); setAuthError(""); setLastFailedForgotEmail(null); }}
                          className="font-bold underline text-red-950 hover:text-black cursor-pointer inline"
                        >
                          Iniciar Sesión
                        </button>{" "}
                        o{" "}
                        <button
                          type="button"
                          onClick={() => { setAuthTab("forgot"); setForgotStep(1); setAuthError(""); setLastFailedForgotEmail(null); }}
                          className="font-bold underline text-red-950 hover:text-black cursor-pointer inline"
                        >
                          Recuperar Contraseña
                        </button>
                        .
                      </p>
                    ) : authError.includes("No encontramos ninguna cuenta") ? (
                      <div className="space-y-1">
                        <p>{authError}</p>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthTab("register");
                            setAuthError("");
                            setLastFailedForgotEmail(null);
                          }}
                          className="text-[11px] font-semibold text-red-900 hover:text-black underline block pt-0.5 cursor-pointer"
                        >
                          → Haz clic aquí para Crear tu Cuenta con este correo
                        </button>
                      </div>
                    ) : (
                      <span>
                        {authError.includes("esperar") && forgotCooldown > 0
                          ? `Debes esperar ${forgotCooldown}s antes de solicitar otro código.`
                          : authError}
                      </span>
                    )}
                  </div>
                )}

                {resendPinSuccess && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{resendPinSuccess}</span>
                  </div>
                )}

                {/* Google Sign-In Button */}
                {authTab !== "forgot" && (
                  <>
                    <a
                      href="/api/store/auth/google?redirect=/checkout"
                      className="w-full border border-slate-300 bg-white text-black py-2.5 px-4 text-xs font-semibold uppercase tracking-wider hover:bg-slate-50 transition-colors flex items-center justify-center gap-2.5 rounded-xs"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                      </svg>
                      <span>Continuar con Google</span>
                    </a>

                    <div className="relative flex items-center justify-center my-1">
                      <div className="border-t border-slate-200 w-full" />
                      <span className="bg-white px-2.5 text-[10px] text-slate-400 uppercase tracking-widest absolute">o con tu correo</span>
                    </div>
                  </>
                )}

                <div className="flex border-b border-slate-200 text-xs font-medium uppercase tracking-wider">
                  <button
                    type="button"
                    onClick={() => { setAuthTab("login"); setAuthError(""); setLastFailedForgotEmail(null); setResendPinSuccess(""); }}
                    className={`py-2 px-4 border-b-2 cursor-pointer transition-colors ${
                      authTab === "login"
                        ? "border-black font-semibold text-black"
                        : "border-transparent text-slate-400 hover:text-black"
                    }`}
                  >
                    Iniciar Sesión
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAuthTab("register"); setAuthError(""); setLastFailedForgotEmail(null); setResendPinSuccess(""); }}
                    className={`py-2 px-4 border-b-2 cursor-pointer transition-colors ${
                      authTab === "register"
                        ? "border-black font-semibold text-black"
                        : "border-transparent text-slate-400 hover:text-black"
                    }`}
                  >
                    Crear Cuenta
                  </button>
                  {authTab === "forgot" && (
                    <button
                      type="button"
                      className="py-2 px-4 border-b-2 border-black font-semibold text-black"
                    >
                      Recuperar Clave
                    </button>
                  )}
                </div>

                {authTab === "forgot" ? (
                  <div className="space-y-4 pt-1">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-black">
                        RECUPERACIÓN DE CONTRASEÑA
                      </h3>
                      <p className="text-xs text-slate-600 font-normal">
                        {forgotStep === 1
                          ? "Ingresa tu correo electrónico registrado y te enviaremos un código PIN para restablecer tu contraseña."
                          : `Ingresa el código PIN recibido en ${authEmail || "tu correo"} y define tu nueva contraseña.`}
                      </p>
                    </div>

                    {forgotStep === 1 ? (
                      <div className="space-y-4">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-black mb-1.5">
                            Correo Electrónico *
                          </label>
                          <input
                            type="email"
                            required
                            value={authEmail}
                            onChange={(e) => {
                              setAuthEmail(e.target.value);
                              if (authError) setAuthError("");
                              if (lastFailedForgotEmail) setLastFailedForgotEmail(null);
                            }}
                            placeholder="nombre@ejemplo.com"
                            className="w-full px-3.5 py-2.5 text-xs text-black border border-slate-300 focus:outline-none focus:border-black rounded-xs bg-white placeholder:text-slate-400 font-mono"
                          />
                        </div>

                        {(() => {
                          const isEmailUnchangedAfterError = Boolean(
                            lastFailedForgotEmail &&
                            authEmail.trim().toLowerCase() === lastFailedForgotEmail
                          );

                          return (
                            <button
                              type="button"
                              onClick={handleAuthSubmit}
                              disabled={authSubmitting || forgotCooldown > 0 || isEmailUnchangedAfterError}
                              className="w-full bg-black text-white py-3.5 px-4 text-xs font-semibold uppercase tracking-widest hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 rounded-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed mt-2"
                            >
                              {authSubmitting ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>Enviando Código...</span>
                                </>
                              ) : forgotCooldown > 0 ? (
                                `Esperar para solicitar (${forgotCooldown}s)`
                              ) : isEmailUnchangedAfterError ? (
                                "Modifica el correo para reintentar"
                              ) : (
                                "Enviar Código de Recuperación"
                              )}
                            </button>
                          );
                        })()}

                        <div className="pt-1 text-center">
                          <button
                            type="button"
                            onClick={() => { setAuthTab("login"); setAuthError(""); setLastFailedForgotEmail(null); setResendPinSuccess(""); }}
                            className="text-[11px] text-slate-500 hover:text-black underline cursor-pointer font-semibold uppercase tracking-wider"
                          >
                            ← Volver a Iniciar Sesión
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-black mb-1.5">
                            Código PIN (6 dígitos) *
                          </label>
                          <input
                            type="text"
                            maxLength={6}
                            required
                            value={forgotPin}
                            onChange={(e) => setForgotPin(e.target.value.replace(/\D/g, ""))}
                            placeholder="123456"
                            className="w-full px-3.5 py-2.5 text-center text-lg font-mono font-bold tracking-[0.4em] text-black border border-slate-300 focus:outline-none focus:border-black rounded-xs bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-black mb-1.5">
                            Nueva Contraseña *
                          </label>
                          <input
                            type="password"
                            required
                            value={forgotNewPassword}
                            onChange={(e) => setForgotNewPassword(e.target.value)}
                            placeholder="Mínimo 8 caracteres"
                            className="w-full px-3.5 py-2.5 text-xs text-black border border-slate-300 focus:outline-none focus:border-black rounded-xs bg-white font-mono"
                          />
                        </div>

                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleResendForgotPin}
                            disabled={authSubmitting || forgotCooldown > 0}
                            className="w-1/2 border border-slate-300 bg-white text-black text-xs font-semibold uppercase tracking-wider py-3.5 rounded-xs hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {forgotCooldown > 0 ? `Reenviar (${forgotCooldown}s)` : "Reenviar PIN"}
                          </button>
                          <button
                            type="button"
                            onClick={handleAuthSubmit}
                            disabled={authSubmitting}
                            className="w-1/2 bg-black text-white text-xs font-semibold uppercase tracking-wider py-3.5 rounded-xs hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
                          >
                            {authSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Cambiar Contraseña"}
                          </button>
                        </div>

                        <div className="pt-1 text-center">
                          <button
                            type="button"
                            onClick={() => { setAuthTab("login"); setForgotStep(1); setAuthError(""); setLastFailedForgotEmail(null); setResendPinSuccess(""); }}
                            className="text-[11px] text-slate-500 hover:text-black underline cursor-pointer font-semibold uppercase tracking-wider"
                          >
                            ← Cancelar y Volver a Iniciar Sesión
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                    {authTab === "register" && (
                      <>
                        <div>
                          <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">Nombre</label>
                          <input
                            type="text"
                            maxLength={50}
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white"
                            placeholder="Ej. María"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">Apellido</label>
                          <input
                            type="text"
                            maxLength={50}
                            value={customerLastname}
                            onChange={(e) => setCustomerLastname(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white"
                            placeholder="Ej. Pérez"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">Cédula / RIF</label>
                          <div className="flex gap-2">
                            <select
                              value={docType}
                              onChange={(e) => setDocType(e.target.value)}
                              className="px-2 py-2 border border-slate-300 text-xs text-black bg-white font-semibold focus:outline-none focus:border-black rounded-xs"
                            >
                              <option value="V">V-</option>
                              <option value="J">J-</option>
                              <option value="E">E-</option>
                              <option value="P">P-</option>
                            </select>
                            <input
                              type="text"
                              maxLength={12}
                              value={docNumber}
                              onChange={(e) => setDocNumber(e.target.value)}
                              className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white font-mono"
                              placeholder="12345678"
                              required
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">Teléfono</label>
                          <input
                            type="tel"
                            maxLength={20}
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white font-mono"
                            placeholder="Ej. 04121234567"
                          />
                        </div>
                      </>
                    )}

                    <div className={authTab === "login" ? "sm:col-span-2" : ""}>
                      <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">Correo Electrónico *</label>
                      <input
                        type="email"
                        maxLength={100}
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white font-mono"
                        placeholder="maria@gmail.com"
                        required
                      />
                    </div>

                    {authTab === "register" && (
                      <div>
                        <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">Confirmar Correo Electrónico *</label>
                        <input
                          type="email"
                          maxLength={100}
                          value={authConfirmEmail}
                          onChange={(e) => setAuthConfirmEmail(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white font-mono"
                          placeholder="Repite tu correo electrónico"
                          required
                        />
                      </div>
                    )}

                    <div className={authTab === "login" ? "sm:col-span-2" : ""}>
                      <div className="flex justify-between items-center mb-1">
                        <label className="block text-[11px] uppercase tracking-wider text-black font-normal">Contraseña (Mínimo 8 caracteres) *</label>
                        {authTab === "login" && (
                          <button
                            type="button"
                            onClick={() => { setAuthTab("forgot"); setForgotStep(1); setAuthError(""); }}
                            className="text-[10px] text-slate-500 hover:text-black underline cursor-pointer"
                          >
                            ¿Olvidaste tu contraseña?
                          </button>
                        )}
                      </div>
                      <input
                        type="password"
                        maxLength={100}
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white font-mono"
                        placeholder="••••••••"
                        required
                      />
                    </div>

                    {authTab === "register" && (
                      <div>
                        <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">Confirmar Contraseña *</label>
                        <input
                          type="password"
                          maxLength={100}
                          value={authConfirmPassword}
                          onChange={(e) => setAuthConfirmPassword(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white font-mono"
                          placeholder="Repite tu contraseña"
                          required
                        />
                      </div>
                    )}
                  </div>
                )}

                {authTab !== "forgot" && (
                  <button
                    type="button"
                    onClick={handleAuthSubmit}
                    disabled={authSubmitting}
                    className="w-full bg-black text-white py-3 px-4 text-xs font-normal uppercase tracking-widest hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 rounded-xs cursor-pointer"
                  >
                    {authSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : authTab === "register" ? "Crear Cuenta" : "Iniciar Sesión"}
                  </button>
                )}
              </div>
            ) : (
              /* LOGGED IN CUSTOMER FIELDS WITH DELIVERY MODE SELECTOR */
              <div className="space-y-5 pt-1">
                {/* Switcher de Modalidad de Entrega */}
                <div className="space-y-2">
                  <label className="block text-[11px] uppercase tracking-wider text-black font-semibold">
                    MODALIDAD DE ENTREGA *
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setDeliveryMethod("envio")}
                      className={`p-3.5 border text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 rounded-xs transition-all cursor-pointer ${
                        deliveryMethod === "envio"
                          ? "border-black bg-black text-white shadow-xs font-bold"
                          : "border-slate-300 bg-white text-slate-700 hover:border-black"
                      }`}
                    >
                      <Truck className="w-4 h-4 shrink-0" />
                      <span>Envío por Agencia</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeliveryMethod("retiro")}
                      className={`p-3.5 border text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 rounded-xs transition-all cursor-pointer ${
                        deliveryMethod === "retiro"
                          ? "border-black bg-black text-white shadow-xs font-bold"
                          : "border-slate-300 bg-white text-slate-700 hover:border-black"
                      }`}
                    >
                      <Store className="w-4 h-4 shrink-0" />
                      <span>Retiro en Tienda</span>
                    </button>
                  </div>
                </div>

                {/* Customer Contact Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-1">
                  <div>
                    <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">
                      NOMBRE *
                    </label>
                    <input
                      type="text"
                      maxLength={50}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white"
                      placeholder="Ej. María"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">
                      APELLIDO *
                    </label>
                    <input
                      type="text"
                      maxLength={50}
                      value={customerLastname}
                      onChange={(e) => setCustomerLastname(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white"
                      placeholder="Ej. Pérez"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">
                      CÉDULA / RIF *
                    </label>
                    <div className="flex gap-2">
                      <select
                        value={docType}
                        onChange={(e) => setDocType(e.target.value)}
                        className="px-2 py-2 border border-slate-300 text-xs text-black bg-slate-50 font-semibold focus:outline-none focus:border-black rounded-xs"
                      >
                        <option value="V">V-</option>
                        <option value="J">J-</option>
                        <option value="E">E-</option>
                        <option value="P">P-</option>
                      </select>
                      <input
                        type="text"
                        maxLength={12}
                        value={docNumber}
                        onChange={(e) => setDocNumber(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white font-mono"
                        placeholder="12345678"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">
                      TELÉFONO DE CONTACTO *
                    </label>
                    <input
                      type="tel"
                      maxLength={20}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white font-mono"
                      placeholder="Ej. 04121234567"
                      required
                    />
                  </div>
                </div>

                {/* Conditional Shipping Agency Selector vs Pickup Store Selector */}
                {deliveryMethod === "envio" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-1">
                    <div>
                      <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">
                        EMPRESA DE ENVÍO / AGENCIA *
                      </label>
                      <select
                        value={shippingCompany}
                        onChange={(e) => setShippingCompany(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 text-xs font-semibold text-black bg-white focus:outline-none focus:border-black rounded-xs uppercase tracking-wider"
                      >
                        <option value="MRW">MRW</option>
                        <option value="Zoom">Zoom</option>
                        <option value="Tealca">Tealca</option>
                        <option value="Domesa">Domesa</option>
                        <option value="LAE">LAE</option>
                        <option value="Otra">Otra...</option>
                      </select>
                    </div>
                    {shippingCompany === "Otra" && (
                      <div>
                        <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">
                          ESPECIFICAR EMPRESA DE ENVÍO *
                        </label>
                        <input
                          type="text"
                          maxLength={50}
                          value={customShippingCompany}
                          onChange={(e) => setCustomShippingCompany(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white"
                          placeholder="Ej. Liberty Express, DHL, Fletes GAG..."
                          required
                        />
                      </div>
                    )}
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">
                        DIRECCIÓN DE ENVÍO COMPLETA / AGENCIA (MRW, ZOOM, TEALCA) *
                      </label>
                      <textarea
                        rows={2}
                        maxLength={250}
                        value={address}
                        onChange={(e) => {
                          setAddress(e.target.value);
                          setSavedUserAddress(e.target.value);
                        }}
                        className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white"
                        placeholder="Ej. Estado, Ciudad, Municipio, Dirección exacta o Nombre y Código de Agencia (MRW, Zoom, Tealca)..."
                        required
                      />
                    </div>
                  </div>
                ) : (
                  /* Store Pickup Office Selector Cards (Minimalist Style) */
                  <div className="space-y-4 pt-2 border-t border-slate-100">
                    <label className="block text-[11px] uppercase tracking-wider text-black font-semibold">
                      SELECCIONA LA SUCURSAL DE RETIRO *
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(["maracay", "caracas"] as StoreOfficeKey[]).map((key) => {
                        const office = STORE_OFFICES[key];
                        const isAvailable = office.isAvailable;
                        const isSelected = selectedOffice === key && isAvailable;
                        return (
                          <div
                            key={key}
                            onClick={() => {
                              if (isAvailable) setSelectedOffice(key);
                            }}
                            className={`p-4 border transition-all rounded-xs space-y-1.5 ${
                              !isAvailable
                                ? "bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed select-none"
                                : isSelected
                                ? "bg-white border-black ring-1 ring-black cursor-pointer"
                                : "bg-white border-slate-200 hover:border-black cursor-pointer"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-xs font-bold uppercase tracking-wider ${isAvailable ? "text-black" : "text-slate-500"}`}>
                                {office.name}
                              </span>
                              {isSelected ? (
                                <span className="w-2 h-2 rounded-full bg-black shrink-0" />
                              ) : !isAvailable ? (
                                <span className="text-[9px] font-semibold bg-slate-200 text-slate-600 px-2 py-0.5 rounded-xs uppercase tracking-wider shrink-0">
                                  Próximamente
                                </span>
                              ) : null}
                            </div>
                            <p className="text-xs text-slate-500 font-normal leading-relaxed">{office.address}</p>
                            <p className="text-[10px] text-slate-400 font-mono uppercase tracking-wider">
                              {office.hours}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Información Breve de la Sede y Plazo Estimado */}
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xs text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                        <span className="font-bold text-black uppercase tracking-wider text-[11px]">
                          DETALLES DE RETIRO — {STORE_OFFICES[selectedOffice].shortName.toUpperCase()}
                        </span>
                        <a
                          href={STORE_OFFICES[selectedOffice].mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider font-semibold text-black hover:underline"
                        >
                          <span>VER EN MAPA</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600 text-[11px]">
                        <span>Teléfono: <strong className="text-black font-mono">{STORE_OFFICES[selectedOffice].phone}</strong></span>
                        <span>Plazo de preparación: <strong className="text-black font-semibold uppercase">{PICKUP_ESTIMATED_TIME}</strong></span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* SECTION 3: MÉTODO DE PAGO Y NOTAS DE ENTREGA */}
          <section className="border border-slate-200 p-5 sm:p-7 space-y-4 bg-white rounded-xs">
            <div className="pb-3 border-b border-slate-200">
              <h2 className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-black">
                3. MÉTODO DE PAGO Y NOTAS DE ENTREGA
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">
                  Selecciona Método de Pago Preferido:
                </label>
                <select
                  value={selectedPaymentType}
                  onChange={(e) => setSelectedPaymentType(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-300 text-xs font-semibold text-black bg-white focus:outline-none focus:border-black rounded-xs uppercase tracking-wider"
                >
                  {deliveryMethod === "retiro" && (
                    <option value="Efectivo en Tienda (USD Divisas)">Efectivo en Tienda (USD Divisas)</option>
                  )}
                  <option value="Pago Móvil">Pago Móvil</option>
                  <option value="Transferencia Bancaria">Transferencia Bancaria</option>
                  <option value="Zelle">Zelle</option>
                  <option value="USDT">USDT (Binance)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">
                  Nota Opcional de Entrega
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white"
                  placeholder="Ej. Horario de entrega o detalles de empaque..."
                />
              </div>
            </div>

            {/* Visualización de Datos de Pago — Estilo Minimalista Lefties/Zara */}
            {isAuthenticated && (
              hasOutOfStock || hasInsufficientStock ? (
                <div className="pt-3 border-t border-slate-100">
                  <div className="bg-slate-50 border border-slate-200 p-4 rounded-xs text-xs space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-black">
                      Datos de pago no disponibles
                    </p>
                    <p className="text-slate-500 text-xs leading-relaxed">
                      {hasOutOfStock
                        ? hasAnyUnavailable && !hasAnySoldOut
                          ? "Tu cesta contiene prendas que ya no están disponibles. Elimínalas en el resumen para visualizar los datos de pago y realizar la transferencia."
                          : hasAnyUnavailable && hasAnySoldOut
                          ? "Tu cesta contiene prendas agotadas o no disponibles. Elimínalas en el resumen para visualizar los datos de pago y realizar la transferencia."
                          : "Tu cesta contiene prendas agotadas. Elimínalas en el resumen para visualizar los datos de pago y realizar la transferencia."
                        : "Algunas prendas superan las unidades disponibles. Ajusta las cantidades en el resumen para visualizar los datos de pago."}
                    </p>
                    <div className="pt-1 flex flex-wrap items-center gap-3">
                      {hasOutOfStock ? (
                        <button
                          type="button"
                          onClick={removeOutOfStockItems}
                          className="text-[10px] uppercase tracking-widest font-semibold text-black underline hover:opacity-60 transition-opacity cursor-pointer"
                        >
                          {hasAnyUnavailable ? "Eliminar prendas no disponibles" : "Eliminar prendas agotadas"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={adjustQuantitiesToAvailableStock}
                          className="text-[10px] uppercase tracking-widest font-semibold text-black underline hover:opacity-60 transition-opacity cursor-pointer"
                        >
                          Ajustar cantidades al máximo
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : !selectedPaymentType.includes("Efectivo") ? (
                <div className="pt-2 space-y-4 border-t border-slate-100">
                  <div className="space-y-3 text-xs">
                    <span className="text-[11px] font-semibold text-black uppercase tracking-wider block">
                      DATOS DE PAGO ({selectedPaymentType.toUpperCase()}):
                    </span>

                    {banksLoading ? (
                      <div className="py-3 space-y-2 border-t border-b border-slate-200">
                        <div className="h-3.5 w-1/3 bg-slate-100 animate-pulse" />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          <div className="h-8 w-full bg-slate-100 animate-pulse" />
                          <div className="h-8 w-full bg-slate-100 animate-pulse" />
                        </div>
                      </div>
                    ) : matchingBankAccounts.length > 0 ? (
                      <div className="divide-y divide-slate-100 border-t border-b border-slate-200 py-1">
                        {matchingBankAccounts.map((bank) => (
                          <div key={bank.id} className="py-3 space-y-1.5">
                            <p className="font-bold text-black uppercase tracking-wider text-xs">
                              {bank.bank_name}
                            </p>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-slate-700 text-xs pt-0.5">
                              {bank.account_name && (
                                <p>
                                  <span className="text-slate-400 uppercase text-[10px] tracking-wider font-semibold block">TITULAR:</span>
                                  <span className="font-medium text-black">{bank.account_name}</span>
                                </p>
                              )}
                              {bank.id_number && (
                                <p>
                                  <span className="text-slate-400 uppercase text-[10px] tracking-wider font-semibold block">CÉDULA / RIF:</span>
                                  <span className="font-mono text-black font-semibold">{bank.id_number}</span>
                                </p>
                              )}
                              {bank.phone_number && (
                                <p>
                                  <span className="text-slate-400 uppercase text-[10px] tracking-wider font-semibold block">TELÉFONO PAGO MÓVIL:</span>
                                  <span className="font-mono text-black font-semibold">{bank.phone_number}</span>
                                </p>
                              )}
                              {bank.email && (
                                <p>
                                  <span className="text-slate-400 uppercase text-[10px] tracking-wider font-semibold block">CORREO DE PAGO:</span>
                                  <span className="font-mono text-black">{bank.email}</span>
                                </p>
                              )}
                              {bank.account_num && (
                                <p className="sm:col-span-2">
                                  <span className="text-slate-400 uppercase text-[10px] tracking-wider font-semibold block">NÚMERO DE CUENTA:</span>
                                  <span className="font-mono text-black font-semibold text-xs tracking-wider">{bank.account_num}</span>
                                </p>
                              )}
                            </div>

                            {bank.notes && (
                              <p className="text-[11px] text-slate-500 pt-1 leading-relaxed">
                                {bank.notes}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-slate-500 italic text-xs">
                        Transfiere el monto exacto antes de ingresar el número de referencia.
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    {selectedPaymentType.toLowerCase().includes("zelle") && (
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] uppercase tracking-wider text-black font-semibold mb-1">
                          Nombre y Apellido del Titular de la Cuenta Zelle *
                        </label>
                        <input
                          type="text"
                          maxLength={100}
                          value={zelleHolderName}
                          onChange={(e) => setZelleHolderName(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black rounded-xs bg-white"
                          placeholder="Ej. Carlos Pérez / Maria Rodriguez"
                          required
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">
                        {selectedPaymentType.toLowerCase().includes("zelle") ? "N° de Referencia de Pago (6 a 20 dígitos) *" : "Últimos 8 dígitos de la referencia *"}
                      </label>
                      <input
                        type="text"
                        maxLength={selectedPaymentType.toLowerCase().includes("zelle") ? 20 : 8}
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 text-xs text-black focus:outline-none focus:border-black font-mono font-semibold rounded-xs bg-white"
                        placeholder={selectedPaymentType.toLowerCase().includes("zelle") ? "Ej. 1234567890" : "Ej. 12345678"}
                        required={!selectedPaymentType.includes("Efectivo")}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] uppercase tracking-wider text-black font-normal mb-1">
                        Foto / Captura del Comprobante *
                      </label>

                      <input
                        type="file"
                        id="comprobante-file-input"
                        accept="image/*"
                        onChange={handlePhotoFileChange}
                        disabled={uploadingPhoto}
                        className="hidden"
                      />

                      {paymentPhoto ? (
                        <div className="flex items-center gap-3 bg-slate-50 p-2 border border-slate-200 rounded-xs">
                          <div className="relative w-12 h-12 bg-white rounded-xs overflow-hidden shrink-0 border border-slate-200">
                            <Image src={getOptimizedCloudinaryUrl(paymentPhoto, 400)} alt="Comprobante" fill className="object-cover" loading="lazy" unoptimized />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wider">
                              ✓ Comprobante Adjuntado
                            </p>
                            <p className="text-[9px] text-slate-400 truncate font-mono">
                              {paymentPhoto}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPaymentPhoto("")}
                            className="p-1.5 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                            title="Eliminar comprobante"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <label
                          htmlFor="comprobante-file-input"
                          className={`w-full py-2.5 px-3 border border-dashed border-slate-300 hover:border-black text-xs font-normal text-slate-600 hover:text-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors rounded-xs bg-white ${
                            uploadingPhoto ? "opacity-50 cursor-not-allowed" : ""
                          }`}
                        >
                          {uploadingPhoto ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin text-black" />
                              <span>Subiendo comprobante...</span>
                            </>
                          ) : (
                            <>
                              <Camera className="w-4 h-4 text-black" />
                              <span>Subir Captura de Pantalla / Foto</span>
                            </>
                          )}
                        </label>
                      )}

                      {uploadError && (
                        <p className="text-[10px] text-red-600 font-semibold pt-1">{uploadError}</p>
                      )}
                    </div>
                  </div>
                </div>
              ) : null
            )}
          </section>

          {/* ERROR ALERT */}
          {orderError && (
            <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {orderError}
            </div>
          )}

          {/* SECTION 4: BOTONES DE ACCIÓN */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            {/* Invisible Anti-Bot Honeypot Trap */}
            <div style={{ opacity: 0, position: "absolute", left: "-9999px", pointerEvents: "none" }} aria-hidden="true">
              <input
                type="text"
                name="website_url_hp"
                tabIndex={-1}
                autoComplete="off"
                value={hpField}
                onChange={(e) => setHpField(e.target.value)}
              />
            </div>

            {hasOutOfStock ? (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setStockModalOpen(true)}
                  className="w-full py-4 px-6 text-xs uppercase tracking-widest flex items-center justify-center gap-2 rounded-xs font-semibold bg-black hover:bg-slate-800 text-white transition-all cursor-pointer shadow-xs active:scale-[0.99]"
                >
                  <AlertCircle className="w-4 h-4 text-white" />
                  <span>
                    {hasAnyUnavailable ? "Eliminar prendas no disponibles" : "Eliminar prendas agotadas"}
                  </span>
                </button>
                <p className="text-[10px] text-slate-400 text-center uppercase tracking-wider font-normal">
                  {hasAnyUnavailable
                    ? "Haz clic para ver y eliminar los artículos no disponibles"
                    : "Haz clic para ver y eliminar los artículos agotados"}
                </p>
              </div>
            ) : hasInsufficientStock ? (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setStockModalOpen(true)}
                  className="w-full py-4 px-6 text-xs uppercase tracking-widest flex items-center justify-center gap-2 rounded-xs font-semibold bg-black hover:bg-slate-800 text-white transition-all cursor-pointer shadow-xs active:scale-[0.99]"
                >
                  <AlertCircle className="w-4 h-4 text-white" />
                  <span>Ajustar stock disponible</span>
                </button>
                <p className="text-[10px] text-slate-400 text-center uppercase tracking-wider font-normal">
                  Haz clic para ajustar las cantidades disponibles
                </p>
              </div>
            ) : promoState.isPreview ? (
              <button
                type="button"
                disabled
                className="w-full py-4 px-6 text-xs uppercase tracking-widest flex items-center justify-center gap-2 rounded-xs font-semibold bg-slate-200 text-slate-500 cursor-not-allowed border border-slate-300"
              >
                <Lock className="w-4 h-4" />
                <span>No disponible en vista previa</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={isSubmittingOrder || !isAuthenticated}
                className={`w-full py-4 px-6 text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all rounded-xs font-semibold ${
                  isAuthenticated
                    ? "bg-black hover:bg-slate-800 text-white cursor-pointer shadow-sm hover:shadow active:scale-[0.99]"
                    : "bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-300"
                }`}
              >
                {isSubmittingOrder ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>Procesando Pedido...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <span>Completar pedido</span>
                  </>
                )}
              </button>
            )}

            {/* SEPARADOR "o si prefieres:" */}
            <div className="relative flex py-1 items-center justify-center">
              <div className="flex-grow border-t border-slate-200"></div>
              <span className="shrink mx-3 text-[11px] text-slate-400 lowercase font-medium tracking-wide">
                o si prefieres:
              </span>
              <div className="flex-grow border-t border-slate-200"></div>
            </div>

            {/* BOTÓN BLANCO WHATSAPP */}
            <button
              type="button"
              onClick={handleSendWhatsApp}
              disabled={isSubmittingOrder || promoState.isPreview}
              className="w-full bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed border border-black text-black font-semibold py-3.5 px-6 text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all rounded-xs shadow-2xs cursor-pointer active:scale-[0.99]"
            >
              <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{promoState.isPreview ? "No disponible en vista previa" : "Envía por WhatsApp"}</span>
            </button>

            <p className="text-[11px] text-slate-500 text-center uppercase tracking-wider font-normal pt-1">
              Selecciona tu método preferido para procesar tu orden de inmediato.
            </p>
          </div>
        </form>
      </main>
      )}

      <StockIssueModal
        isOpen={stockModalOpen}
        onClose={() => setStockModalOpen(false)}
        affectedItems={affectedStockItems}
        hasOutOfStock={hasOutOfStock}
        hasInsufficientStock={hasInsufficientStock}
        onRemoveOutOfStock={removeOutOfStockItems}
        onAdjustQuantities={adjustQuantitiesToAvailableStock}
        onOpenCart={openCart}
      />

      <SearchDrawer
        isOpen={searchDrawerOpen}
        onClose={() => setSearchDrawerOpen(false)}
        onSearchSubmit={(q) => router.push(`/catalogo?q=${encodeURIComponent(q)}`)}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={closeCart}
        bcvRate={bcvRate}
      />

      <StoreFooter />
    </div>
  );
}
