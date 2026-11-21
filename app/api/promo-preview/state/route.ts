import { NextResponse } from "next/server";
import { getPromoState } from "@/lib/promo/server";

export const dynamic = "force-dynamic";

/**
 * Returns the live preview promo state when a valid httpOnly `promo_preview` cookie is present.
 * Always served with Cache-Control: no-store so preview state is never cached publicly.
 */
export async function GET() {
  const promoState = await getPromoState({ allowPreview: true });

  return NextResponse.json(
    { promoState },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, private, max-age=0",
      },
    }
  );
}
