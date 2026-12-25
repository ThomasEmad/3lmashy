/** One place for the Arabic names of states and categories. */

export const STATUS_LABELS: Record<string, string> = {
  CREATED: "مسودة",
  PUBLISHED: "منشور",
  RECEIVING_OFFERS: "بيستقبل عروض",
  OFFER_SELECTED: "اتفقنا على منفّذ",
  GOING_TO_PICKUP: "رايح يستلم",
  PICKED_UP: "استلم الحاجة",
  IN_TRANSIT: "في الطريق",
  DELIVERED: "اتسلّم",
  COMPLETED: "خلص",
  CANCELLED: "اتلغى",
  EXPIRED: "انتهى وقته",
  INTERVENTION_REQUIRED: "محتاج تدخل من الفريق",
  DISPUTED: "فيه خلاف",
  FRAUD_REVIEW: "مراجعة أمان",
  FAILED_DELIVERY: "التسليم ما تمّش",
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? "حالة غير معروفة";
}

export const CATEGORY_LABELS: Record<string, string> = {
  delivery: "توصيل طلب",
  shopping: "شراء وتوصيل",
  errand: "مشوار",
  custom: "طلب مخصص",
};

export function categoryLabel(slug: string, fallback?: string): string {
  return CATEGORY_LABELS[slug] ?? fallback ?? "طلب";
}
