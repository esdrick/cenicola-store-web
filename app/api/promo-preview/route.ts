import { NextRequest, NextResponse } from "next/server";
import {
  PROMO_PREVIEW_COOKIE_NAME,
  PROMO_PREVIEW_FLAG_COOKIE_NAME,
  verifyPromoPreviewToken,
} from "@/lib/promo/server";

export const dynamic = "force-dynamic";

const TWO_HOURS_SECONDS = 2 * 60 * 60;

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");

  if (!verifyPromoPreviewToken(token)) {
    return NextResponse.json(
      { error: "Token de vista previa inválido o expirado." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Relative Location header avoids Coolify/Traefik internal container host (localhost:3000)
  const response = new NextResponse(null, {
    status: 302,
    headers: {
      Location: "/",
      "Cache-Control": "no-store",
    },
  });

  response.cookies.set({
    name: PROMO_PREVIEW_COOKIE_NAME,
    value: token!,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: TWO_HOURS_SECONDS,
    path: "/",
  });

  // Non-sensitive flag cookie so static/ISR pages only fetch /api/promo-preview/state during preview
  response.cookies.set({
    name: PROMO_PREVIEW_FLAG_COOKIE_NAME,
    value: "1",
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: TWO_HOURS_SECONDS,
    path: "/",
  });

  return response;
}

export async function DELETE() {
  const response = NextResponse.json(
    { ok: true, exited: true },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );

  response.cookies.set({
    name: PROMO_PREVIEW_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
    path: "/",
  });

  response.cookies.set({
    name: PROMO_PREVIEW_FLAG_COOKIE_NAME,
    value: "",
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
    path: "/",
  });

  return response;
}
