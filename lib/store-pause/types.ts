export const STORE_PAUSE_SETTING_KEY = "store_pause_config";
export const VENEZUELA_TZ = "America/Caracas";

export type StorePauseStatus = "inactive" | "scheduled" | "active" | "expired";

export type StorePauseConfig = {
  isPaused: boolean;
  title: string;
  message: string;
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
};

export type StorePauseState = StorePauseConfig & {
  isEffectivelyPaused: boolean;
  status: StorePauseStatus;
  periodLabel: string | null;
};

export const DEFAULT_STORE_PAUSE_TITLE = "VOLVEMOS PRONTO";
export const DEFAULT_STORE_PAUSE_MESSAGE =
  "Nuestra tienda online está en pausa temporal. Explora toda la colección y guarda tus prendas favoritas; reanudaremos los pedidos al finalizar este periodo.";

export const DEFAULT_INACTIVE_STORE_PAUSE_STATE: StorePauseState = {
  isPaused: false,
  title: DEFAULT_STORE_PAUSE_TITLE,
  message: DEFAULT_STORE_PAUSE_MESSAGE,
  startsAt: null,
  endsAt: null,
  updatedAt: null,
  updatedBy: null,
  isEffectivelyPaused: false,
  status: "inactive",
  periodLabel: null,
};
