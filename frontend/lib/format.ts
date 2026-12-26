export const STATUS_LABELS: Record<string, string> = {
  CREATED: "مسودة",
  PUBLISHED: "منشور",
  RECEIVING_OFFERS: "بيستقبل عروض",
  OFFER_SELECTED: "تم اختيار منفذ",
  ACCEPTED: "اتقبل",
  GOING_TO_PICKUP: "في الطريق للاستلام",
  PICKED_UP: "اتسلّم من العميل",
  IN_TRANSIT: "في الطريق",
  DELIVERED: "اتوصّل",
  COMPLETED: "مكتمل",
  CANCELLED: "ملغي",
  EXPIRED: "منتهي",
  DISPUTED: "نزاع",
  INTERVENTION_REQUIRED: "محتاج تدخل",
  FRAUD_REVIEW: "مراجعة أمان",
  FAILED_DELIVERY: "تعذّر التوصيل",
};

export const STATUS_TONE: Record<string, string> = {
  CREATED: "bg-line/70 text-ink-soft",
  PUBLISHED: "bg-brand-50 text-brand-700",
  RECEIVING_OFFERS: "bg-brand-50 text-brand-700",
  OFFER_SELECTED: "bg-saffron-100 text-saffron-600",
  ACCEPTED: "bg-saffron-100 text-saffron-600",
  GOING_TO_PICKUP: "bg-saffron-100 text-saffron-600",
  PICKED_UP: "bg-brand-100 text-brand-700",
  IN_TRANSIT: "bg-brand-100 text-brand-700",
  DELIVERED: "bg-brand-100 text-brand-900",
  COMPLETED: "bg-ink/10 text-ink",
  CANCELLED: "bg-red-50 text-red-700",
  EXPIRED: "bg-line/70 text-muted",
  DISPUTED: "bg-purple-50 text-purple-700",
  INTERVENTION_REQUIRED: "bg-red-50 text-red-700",
  FRAUD_REVIEW: "bg-red-50 text-red-700",
  FAILED_DELIVERY: "bg-red-50 text-red-700",
};

export const VERIFICATION_LABELS: Record<string, string> = {
  UNVERIFIED: "غير موثّق",
  PENDING: "قيد التوثيق",
  VERIFIED: "موثّق",
  RESTRICTED: "مقيّد",
  SUSPENDED: "موقوف",
  UNDER_REVIEW: "تحت المراجعة",
};

export const ROLE_LABELS: Record<string, string> = {
  CUSTOMER: "عميل",
  EXECUTOR: "منفّذ",
  STAFF: "فريق عالماشي",
};

export function money(piasters: number): string {
  return `${(piasters / 100).toFixed(2)} ج.م`;
}

/** Short form for map pins: whole pounds, no piasters. */
export function compactMoney(piasters: number): string {
  const pounds = piasters / 100;
  const rounded = Number.isInteger(pounds) ? pounds : Math.round(pounds);
  return `${rounded.toLocaleString("en-US")} ج.م`;
}

export function egpToPiasters(value: string): number {
  const normalized = value.replace(/[^\d.]/g, "");
  if (!normalized) return 0;
  return Math.round(Number(normalized) * 100);
}

// The app is for Egypt, so every time on screen is Cairo time. Pinning the
// zone is what keeps the server-rendered text and the browser's own render the
// same; without it the server prints UTC and the page re-renders on hydration.
// The -u-nu-latn tag is deliberate: prices, distances and dates are written
// with Latin digits everywhere, the way they are written in Egypt, so a card
// never shows two kinds of numeral in one line.
const dateFormatter = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Cairo",
});

export function dateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return dateFormatter.format(date);
}

export function timeOnly(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Cairo",
  }).format(date);
}

export function shortDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    day: "numeric",
    month: "short",
    timeZone: "Africa/Cairo",
  }).format(date);
}

/**
 * System-generated state reasons are stored in English in the audit record.
 * This maps them for display only; a reason typed by a person is shown exactly
 * as typed, and the stored history is never rewritten.
 */
/** PRD 12.1, in the words people actually use. */
export const DISPUTE_CATEGORY_LABELS: Record<string, string> = {
  MISSING_ITEM: "حاجة ناقصة",
  DAMAGED_ITEM: "حاجة اتكسرت أو اتخربت",
  INCORRECT_PURCHASE: "جاب حاجة غلط",
  FAILED_DELIVERY: "محدش وصّل",
  UNAUTHORIZED_SPENDING: "صرف من غير إذني",
  DELAYED_EXECUTION: "اتأخر كتير",
  MISCONDUCT: "تعامل وحش",
  SUSPECTED_FRAUD: "حاسس إن فيه نصب",
};

/** Every reason the system writes into a task's history, in English, and what
 *  the page says instead. A new one added on the server belongs here too. */
export const SYSTEM_REASON_LABELS: Record<string, string> = {
  "Task created": "تم إنشاء الطلب",
  "Customer published the task": "نشر العميل الطلب",
  "Offers opened": "بدأ استقبال العروض",
  "Offer selected": "تم اختيار عرض المنفّذ",
  "Executor accepted the task": "استلم المنفّذ الطلب",
  "Customer selected an offer": "اختار العميل عرض المنفّذ",
  "Selected offer accepted": "تم قبول العرض المختار",
};

const ARABIC_TEXT = /[\u0600-\u06FF]/;

/**
 * A stored reason, as the page says it.
 *
 * The record keeps what was written: system steps in English, and a person's
 * own words in Arabic. The page says the Arabic line for a known system step,
 * keeps a person's words exactly as he wrote them, and - for anything else,
 * including a system step nobody has mapped yet - says a neutral line instead
 * of leaking English onto an Arabic page.
 */
export function reasonLabel(reason: string): string {
  const text = (reason ?? "").trim();
  if (!text) return "";

  // A dispute being resolved: "dispute 12: <the staff note>".
  const resolved = text.match(/^dispute (\d+):\s*([\s\S]*)$/i);
  if (resolved) {
    const note = resolved[2].trim();
    return `نزاع #${resolved[1]}${note ? ` · ${note}` : ""}`;
  }

  // A dispute being opened: "<CATEGORY>: <what the person wrote>".
  const coded = text.match(/^([A-Z_]{3,}):\s*([\s\S]*)$/);
  if (coded) {
    const label = DISPUTE_CATEGORY_LABELS[coded[1]];
    if (label) {
      const note = coded[2].trim();
      return note ? `${label} · ${note}` : label;
    }
  }

  const known = SYSTEM_REASON_LABELS[text];
  if (known) return known;

  // Arabic is somebody's own words: shown as written, never rewritten.
  if (ARABIC_TEXT.test(text)) return text;

  return "خطوة في الطلب";
}

export function fieldValueLabel(value: unknown): string {
  if (typeof value === "boolean") return value ? "أيوه" : "لأ";
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * A time the way a person says it: "النهاردة 6 م", "بكرة 10 ص", and the date
 * only when it is further out. Latin digits, because that is what the street
 * uses, and a 12-hour clock because nobody says "14:00" out loud.
 */
export function whenWords(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const hours = date.getHours();
  const suffix = hours < 12 ? "ص" : "م";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const clock = `${hour12}:${String(date.getMinutes()).padStart(2, "0")} ${suffix}`;

  const startOfDay = (input: Date) => new Date(input.getFullYear(), input.getMonth(), input.getDate()).getTime();
  const today = startOfDay(new Date());
  const day = startOfDay(date);
  const days = Math.round((day - today) / 86_400_000);
  if (days === 0) return `النهاردة ${clock}`;
  if (days === 1) return `بكرة ${clock}`;
  if (days === -1) return `امبارح ${clock}`;
  return `${date.getDate()} ${date.toLocaleDateString("ar-EG", { month: "long" })} ${clock}`;
}
