import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { PROMO_CACHE_TAG } from "@/lib/promo/server";
import { STORE_PAUSE_CACHE_TAG } from "@/lib/store-pause/server";

export const dynamic = "force-dynamic";

function secretsMatch(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const providedSecret = request.headers.get("x-revalidate-secret");
  const expectedSecret = process.env.STORE_REVALIDATE_SECRET;

  if (!secretsMatch(providedSecret, expectedSecret)) {
    return NextResponse.json(
      { error: "No autorizado" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  revalidateTag(PROMO_CACHE_TAG);
  revalidateTag(STORE_PAUSE_CACHE_TAG);
  revalidatePath("/", "layout");

  return NextResponse.json(
    {
      revalidated: true,
      tags: [PROMO_CACHE_TAG, STORE_PAUSE_CACHE_TAG],
      timestamp: Date.now(),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
