import { NextResponse } from "next/server";
import { getFreshStorePauseState } from "@/lib/store-pause/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const pauseState = await getFreshStorePauseState();

  return NextResponse.json(
    { pauseState },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
