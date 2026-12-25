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

export function egpToPiasters(value: string): number {
  const normalized = value.replace(/[^\d.]/g, "");
  if (!normalized) return 0;
  return Math.round(Number(normalized) * 100);
}

const dateFormatter = new Intl.DateTimeFormat("ar-EG", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

export function dateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return dateFormatter.format(date);
}

export function shortDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short" }).format(date);
}
