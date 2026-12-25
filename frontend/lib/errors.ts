/**
 * Arabic rendering of the API's stable error codes.
 *
 * The backend answers every failure with `{error: {code, message, details}}`
 * where `message` is English. The interface is Arabic-only, so the code is what
 * we translate - never the server string. A code we do not know still gets a
 * sensible Arabic sentence, so a new backend code can never leak English.
 */

export type ApiErrorBody = {
  code?: string;
  message?: string;
  details?: Record<string, unknown> | null;
};

const MESSAGES: Record<string, string> = {
  validation_error: "في بيانات ناقصة أو مش مظبوطة. راجع الحقول اللي تحتها.",
  invalid_credentials: "رقم الموبايل أو كلمة السر مش صح.",
  authentication_required: "لازم تسجّل دخول الأول.",
  permission_denied: "الحساب ده مش مسموح له بالإجراء ده.",
  forbidden_role: "الحساب ده مش مسموح له بالإجراء ده.",
  not_found: "الحاجة اللي بتدور عليها مش موجودة.",
  invalid_transition: "تغيير الحالة ده مش مسموح في الوضع الحالي للطلب.",
  order_value_exceeded: "إجمالي قيمة الطلب أكبر من الحد المسموح (١٠٠٠ ج.م).",
  business_rule_violation: "فيه قاعدة في المنصة بتمنع الإجراء ده دلوقتي.",
  conflict: "حد تاني عدّل الطلب في نفس اللحظة. حدّث الصفحة وجرّب تاني.",
  otp_invalid: "كود التأكيد مش صح.",
  phone_not_verified: "لازم تأكد رقم الموبايل الأول.",
  phone_already_registered: "الرقم ده متسجل قبل كده. سجّل دخول بدل ما تعمل حساب جديد.",
  otp_resend_too_soon: "استنى شوية قبل ما تطلب كود جديد.",
  server_error: "حصلت مشكلة عندنا. جرّب تاني بعد شوية.",
  request_failed: "تعذّر إتمام الطلب. جرّب تاني.",
};

const FIELD_LABELS: Record<string, string> = {
  phone: "رقم الموبايل",
  password: "كلمة السر",
  name: "الاسم",
  code: "كود التأكيد",
  role: "نوع الحساب",
  title: "عنوان الطلب",
  category: "التصنيف",
  details: "التفاصيل",
  budget: "الميزانية",
  pickup_address: "مكان الاستلام",
  dropoff_address: "مكان الوصول",
  scheduled_for: "ميعاد التنفيذ",
  fields: "بيانات الطلب",
  reason: "السبب",
  status: "الحالة",
};

export function arabicMessage(code?: string, details?: Record<string, unknown> | null): string {
  const base = (code && MESSAGES[code]) || MESSAGES.request_failed;
  const fields = offendingFields(details);
  if (fields.length === 0) return base;
  return `${base} (${fields.join("، ")})`;
}

function offendingFields(details?: Record<string, unknown> | null): string[] {
  if (!details || typeof details !== "object") return [];
  const names = Object.keys(details).filter((key) => key !== "detail" && key !== "code");
  const labels = names.map((key) => FIELD_LABELS[key]).filter(Boolean) as string[];
  return Array.from(new Set(labels)).slice(0, 3);
}
