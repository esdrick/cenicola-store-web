import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || !Array.isArray(body.ids)) {
      return NextResponse.json(
        { error: "Se requiere un arreglo de ids" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const rawIds: unknown[] = body.ids;
    const uniqueIds: string[] = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
          .map((id) => id.trim())
      )
    ).slice(0, 200);

    if (uniqueIds.length === 0) {
      return NextResponse.json(
        { activeIds: [] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const activeProducts = await prisma.product.findMany({
      where: {
        id: { in: uniqueIds },
        is_active: true,
      },
      select: { id: true },
    });

    return NextResponse.json(
      { activeIds: activeProducts.map((p) => p.id) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("POST /api/store/products/availability error:", error);
    return NextResponse.json(
      { error: "Error al verificar disponibilidad de productos" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
