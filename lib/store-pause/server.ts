import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_INACTIVE_STORE_PAUSE_STATE,
  STORE_PAUSE_SETTING_KEY,
  type StorePauseConfig,
  type StorePauseState,
} from "./types";
import { evaluateStorePauseWindow } from "./schedule";

export const STORE_PAUSE_CACHE_TAG = "store-pause";

function parseRawConfig(value: string | null | undefined, updatedAt?: Date): StorePauseConfig {
  if (!value) {
    return {
      isPaused: false,
      title: DEFAULT_INACTIVE_STORE_PAUSE_STATE.title,
      message: DEFAULT_INACTIVE_STORE_PAUSE_STATE.message,
      startsAt: null,
      endsAt: null,
      updatedAt: null,
      updatedBy: null,
    };
  }

  try {
    const parsed = JSON.parse(value) as Partial<StorePauseConfig>;
    if (!parsed || typeof parsed !== "object") {
      return { ...DEFAULT_INACTIVE_STORE_PAUSE_STATE };
    }
    return {
      isPaused: Boolean(parsed.isPaused),
      title:
        typeof parsed.title === "string" && parsed.title.trim()
          ? parsed.title.trim()
          : DEFAULT_INACTIVE_STORE_PAUSE_STATE.title,
      message:
        typeof parsed.message === "string" && parsed.message.trim()
          ? parsed.message.trim()
          : DEFAULT_INACTIVE_STORE_PAUSE_STATE.message,
      startsAt:
        typeof parsed.startsAt === "string" && parsed.startsAt.trim() ? parsed.startsAt : null,
      endsAt: typeof parsed.endsAt === "string" && parsed.endsAt.trim() ? parsed.endsAt : null,
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : updatedAt
          ? updatedAt.toISOString()
          : null,
      updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : null,
    };
  } catch {
    return { ...DEFAULT_INACTIVE_STORE_PAUSE_STATE };
  }
}

const getCachedRawStorePauseConfig = unstable_cache(
  async (): Promise<StorePauseConfig> => {
    try {
      const row = await prisma.systemSetting.findUnique({
        where: { key: STORE_PAUSE_SETTING_KEY },
      });
      if (!row) return { ...DEFAULT_INACTIVE_STORE_PAUSE_STATE };
      return parseRawConfig(row.value, row.updated_at);
    } catch (err) {
      console.warn("[StorePause] Unable to read store_pause_config (falling back to active):", err);
      return { ...DEFAULT_INACTIVE_STORE_PAUSE_STATE };
    }
  },
  ["store-pause-config-default"],
  {
    tags: [STORE_PAUSE_CACHE_TAG],
    revalidate: 60,
  }
);

/**
 * Cache-safe reader for static/ISR layouts and pages (does NOT call cookies()).
 * Evaluates startsAt / endsAt per render.
 */
export async function getPublicStorePauseState(): Promise<StorePauseState> {
  const raw = await getCachedRawStorePauseConfig();
  return evaluateStorePauseWindow(raw, new Date());
}

/**
 * Uncached, authoritative DB reader for checkout, cart validation, and live status checks.
 * Ensures zero cache lag the instant an admin pauses or resumes web purchases.
 */
export async function getFreshStorePauseState(): Promise<StorePauseState> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: STORE_PAUSE_SETTING_KEY },
    });
    if (!row) return { ...DEFAULT_INACTIVE_STORE_PAUSE_STATE };
    const raw = parseRawConfig(row.value, row.updated_at);
    return evaluateStorePauseWindow(raw, new Date());
  } catch (err) {
    console.warn("[StorePause] Fresh DB read failed (falling back to active):", err);
    return { ...DEFAULT_INACTIVE_STORE_PAUSE_STATE };
  }
}
