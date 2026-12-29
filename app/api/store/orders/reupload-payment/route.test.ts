import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { REUPLOAD_WINDOW_HOURS } from "@/lib/order-utils";

const mockOrderFindFirst = vi.fn();
const mockOrderPaymentFindFirst = vi.fn();
const mockOrderPaymentCreate = vi.fn();
const mockOrderUpdate = vi.fn();
const mockTransaction = vi.fn();
const mockGetTasa = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    order: {
      findFirst: (...args: unknown[]) => mockOrderFindFirst(...args),
      update: (...args: unknown[]) => mockOrderUpdate(...args),
    },
    orderPayment: {
      findFirst: (...args: unknown[]) => mockOrderPaymentFindFirst(...args),
      create: (...args: unknown[]) => mockOrderPaymentCreate(...args),
    },
    $transaction: (...args: unknown[]) => mockTransaction(...args),
  },
}));

vi.mock("@/lib/tasa-cambio", () => ({
  getTasa: (...args: unknown[]) => mockGetTasa(...args),
}));

import { POST } from "./route";

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest("http://localhost:3000/api/store/orders/reupload-payment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const VALID_BODY = {
  order_number: "ORD-20261229-0001",
  email: "cliente@ejemplo.com",
  payment_type: "pago_movil",
  reference: "12345678",
  payment_photo: "https://res.cloudinary.com/demo/image/upload/v1/comprobante.jpg",
};

function makeBaseOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: "order-1",
    order_number: "ORD-20261229-0001",
    status: "pendiente_pago",
    pricing_method: "bcv",
    total_usd: 25,
    total_bcv_usd: 25,
    total_divisas_usd: 0,
    notes: null,
    created_at: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 hours ago
    payments: [
      {
        id: "pay-1",
        payment_type: "pago_movil",
        status: "rechazado",
        created_at: new Date(Date.now() - 1 * 60 * 60 * 1000),
      },
    ],
    ...overrides,
  };
}

describe("POST /api/store/orders/reupload-payment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOrderPaymentFindFirst.mockResolvedValue(null);
    mockOrderPaymentCreate.mockReturnValue("op-create-payment");
    mockOrderUpdate.mockReturnValue("op-update-order");
    mockTransaction.mockResolvedValue([]);
    mockGetTasa.mockResolvedValue({
      id: "rate-today",
      rate: 62.5,
      eur_rate: null,
      paralelo_rate: null,
      btc_usd: null,
      date: "2026-12-29",
      source: "dolarflow_bcv",
      stale: false,
    });
  });

  it("responde 409 si el pedido ya está verificado (y no modifica su estado)", async () => {
    mockOrderFindFirst.mockResolvedValue(
      makeBaseOrder({ status: "pago_verificado" })
    );

    const res = await POST(makeRequest(VALID_BODY));
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toBeTruthy();
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(mockOrderUpdate).not.toHaveBeenCalled();
  });

  it("responde 409 si el último pago no está rechazado", async () => {
    mockOrderFindFirst.mockResolvedValue(
      makeBaseOrder({
        status: "pendiente_pago",
        payments: [
          {
            id: "pay-2",
            payment_type: "pago_movil",
            status: "pendiente",
            created_at: new Date(Date.now() - 30 * 60 * 1000),
          },
          {
            id: "pay-1",
            payment_type: "pago_movil",
            status: "rechazado",
            created_at: new Date(Date.now() - 90 * 60 * 1000),
          },
        ],
      })
    );

    const res = await POST(makeRequest(VALID_BODY));
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toBeTruthy();
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("responde 409 si el pedido está fuera del plazo de 48 horas", async () => {
    const expiredAt = new Date(
      Date.now() - (REUPLOAD_WINDOW_HOURS + 1) * 60 * 60 * 1000
    );
    mockOrderFindFirst.mockResolvedValue(
      makeBaseOrder({ created_at: expiredAt })
    );

    const res = await POST(makeRequest(VALID_BODY));
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toMatch(/48 horas|venció/i);
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("crea el pago pendiente con amount_ves a la tasa de hoy en el caso válido", async () => {
    mockOrderFindFirst.mockResolvedValue(makeBaseOrder({ total_usd: 25 }));

    const res = await POST(makeRequest(VALID_BODY));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mockGetTasa).toHaveBeenCalledTimes(1);
    expect(mockOrderPaymentCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        order_id: "order-1",
        payment_type: "pago_movil",
        amount_usd: 25,
        amount_ves: 1562.5, // 25 * 62.5
        exchange_rate_id: "rate-today",
        reference: "12345678",
        payment_photo: VALID_BODY.payment_photo,
        status: "pendiente",
      }),
    });
    expect(mockOrderUpdate).toHaveBeenCalledWith({
      where: { id: "order-1" },
      data: expect.objectContaining({
        status: "pendiente_pago",
      }),
    });
    expect(mockTransaction).toHaveBeenCalledTimes(1);
  });
});
