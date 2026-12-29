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
  validation_error: "في حاجة ناقصة أو مش مظبوطة. بص على الحقول اللي تحتها.",
  invalid_credentials: "الرقم أو كلمة السر مش صح. جرّب تاني.",
  authentication_required: "لازم تدخل بحسابك الأول.",
  permission_denied: "حسابك مش مسموح له بالإجراء ده.",
  forbidden_role: "حسابك مش مسموح له بالإجراء ده.",
  not_found: "الحاجة اللي بتدور عليها مش موجودة.",
  invalid_transition: "الطلب مش في وضع يسمح بالخطوة دي دلوقتي.",
  order_value_exceeded: "الطلب تعدّى الحد: 1000 ج.م.",
  business_rule_violation: "فيه قاعدة في عالماشي بتمنع الخطوة دي دلوقتي.",
  conflict: "حد تاني عدّل الطلب في نفس اللحظة. حدّث الصفحة وجرّب تاني.",
  otp_invalid: "الكود مش صح. اتأكد منه أو اطلب واحد جديد.",
  phone_not_verified: "أكد رقمك الأول، وبعدها نكمل.",
  // The gate moved here from sign-up: browsing needs no number, posting does.
  phone_required: "ضيف رقم موبايل لحسابك الأول، وبعدها تقدر تطلب أو تاخد مشوار.",
  //: Neutral on purpose. Telling someone what not to write is how the idea gets
  //: into their head; the block is the protection, and the sentence only says
  //: the message did not go.
  contact_details_blocked: "الرسالة مش اتبعتت. جرّب تصيغها بشكل تاني.",
  phone_already_registered: "الرقم ده متسجل عندنا. ادخل بحسابك بدل ما تفتح واحد جديد.",
  verification_channel_unavailable:
    "إرسال الأكواد مش متظبّط على السيرفر لسه، فالكود مش هيوصلك. كلّمنا وهنسجّلك بإيدينا لحد ما نظبطه.",
  totp_required: "لازم تفعّل التحقق بخطوتين الأول من صفحة الأمان.",
  totp_already_enrolled: "التحقق بخطوتين مفعّل بالفعل على الحساب ده.",
  totp_required_for_staff: "حساب الموظف مش مسموح له يقفل التحقق بخطوتين.",
  otp_resend_too_soon: "استنى شوية قبل ما تطلب كود تاني.",
  too_many_attempts: "كلمة السر اتكتبت غلط كتير. استنى ربع ساعة وجرّب تاني.",
  task_code_invalid: "الكود مش صح. اتأكد من الأرقام اللي صاحب الطلب قالها وجرّب تاني.",
  task_code_expired: "الكود ده انتهت صلاحيته. صاحب الطلب يفتح صفحة الطلب ويجيب كود جديد.",
  task_code_locked: "جرّبت غلط كتير على الكود ده، فقفلناه. صاحب الطلب يطلّع كود جديد من صفحة الطلب.",
  // Escrow: the customer's money, in words both sides can act on.
  escrow_not_due: "لسه محدش اتختار للطلب، فمفيش حاجة تتدفع دلوقتي.",
  escrow_already_held: "التحويل اتأكد عندنا خلاص.",
  escrow_released: "المبلغ اتحرر للمنفّذ.",
  escrow_not_claimed: "مفيش تحويل محتاج تأكيد على الطلب ده.",
  escrow_task_unfinished: "الطلب لسه مخلصش.",
  escrow_window_open: "لسه في مدة سماح، وبعدها الفلوس بتتحرر لوحدها.",
  escrow_disputed: "فيه نزاع مفتوح، والفلوس بتفضل محجوزة لحد ما يتحل.",
  escrow_refund_needs_cancel: "مينفعش نرجّع الفلوس والطلب لسه شغّال.",
  withdrawal_over_balance: "المبلغ أكبر من رصيدك المتاح، قلّله وجرّب تاني.",
  withdrawal_already_decided: "طلب السحب ده اتحسم خلاص.",
  escrow_not_released: "مفيش تحرير محتاج تصحيح على الطلب ده.",
  escrow_release_has_a_transfer: "الطلب ده فيه تحويل اتسجل، فمينفعش نلغيه من هنا.",
  escrow_not_held: "المبلغ مش محجوز عندنا، فمفيش حاجة تتحرر.",
  confirm_window_open: "لسه صاحب الطلب معاه وقت يأكد الاستلام.",
  dispute_open: "فيه نزاع مفتوح على الطلب، فمحدش يقفله غير الموظف.",
  evidence_locked_by_dispute:
    "فيه نزاع مفتوح على الطلب، فالسجل بيفضل زي ما هو لحد ما يتحل.",
  escrow_reference_reused: "رقم العملية ده مستخدم على طلب تاني. اتأكد من الرقم.",
  dispute_requires_record: "افتح نزاع من صفحة الطلب، عشان يتسجل ويتشاف.",
  message_empty: "اكتب رسالة الأول.",
  message_too_long: "الرسالة طويلة أوي. قصّرها شوية.",
  message_thread_not_open: "الكلام بيفتح بعد ما حد ياخد الطلب.",
  offer_amount_out_of_range: "أعلى عرض على عالماشي 1000 ج.م. اكتب رقم أقل من كده.",
  offer_eta_out_of_range: "وقت الوصول مش في المدى المسموح. اختار وقت أقرب.",
  offer_limit_reached: "وصلت لأقصى عدد عروض مسموح على الطلب ده.",
  offer_not_pending: "العرض ده اتغيّر خلاص، فمش هينفع تعدّله دلوقتي.",
  offer_not_reopenable: "العرض ده مش هينفع ترجّعه تاني.",
  offer_window_closed: "العروض على الطلب ده اتقفلت.",
  own_task_offer: "طلبك انت، مش هتقدر تقدّم عليه عرض.",
  task_not_rateable: "التقييم بيتفتح بعد ما الطلب يخلص.",
  rating_already_given: "انت قيّمته خلاص.",
  dispute_already_open: "فيه نزاع مفتوح على الطلب ده بالفعل، وهو اللي بنراجعه دلوقتي.",
  dispute_closed: "النزاع ده اتقفل خلاص.",
  task_code_missing: "مفيش كود شغّال على الطلب ده دلوقتي. صاحب الطلب يفتح صفحة الطلب ويجيب الكود.",
  server_error: "حصلت مشكلة عندنا. جرّب كمان شوية.",
  request_failed: "مقدرناش نكمّل. جرّب تاني.",

  //: Codes the backend raises that were missing here, so their specific
  //: sentences never reached a person. backend/tests/test_error_codes.py now
  //: fails the suite when a backend code has no entry, so this cannot rot.
  task_not_editable: "الطلب ده اتقفل للتعديل. تقدر تلغيه وتنشر واحد جديد.",
  not_on_the_way: "البلاغ ده بيشتغل وانت في السكة أو عند الاستلام أو معاك الحاجة.",
  nudge_too_soon: "بلّغت صاحب الطلب قريب. استنى شوية قبل ما تبعت تاني.",
  saved_address_limit: "وصلت لأقصى عدد أماكن محفوظة. امسح مكان عشان تضيف غيره.",
  saved_address_duplicate_label: "عندك مكان محفوظ بنفس الاسم ده. غيّر الاسم.",
  tracking_not_active: "تتبع المكان بيفتح بعد ما الطلب يبدأ.",
  channel_required: "اختار طريقة توصلك بيها الكود الأول.",
  email_already_registered: "الإيميل ده متسجل عندنا. ادخل بحسابك.",
  google_signin_failed: "الدخول بجوجل مكمّلش. جرّب تاني أو ادخل بالرقم.",
  google_not_configured: "الدخول بجوجل مش متظبّط على السيرفر لسه.",
  google_email_unverified: "إيميل جوجل ده مش متأكد عند جوجل نفسه.",
  totp_challenge_expired: "وقت الكود خلص. اطلب واحد جديد.",
  totp_challenge_used: "الدخول ده اتستخدم خلاص. ادخل بكلمة السر تاني.",
  cancel_needs_agreement: "البضاعة بقت في إيد المنفّذ. اتفق معاه على الإلغاء، أو افتح نزاع.",
  post_pickup_fee_unset: "الطلب اتلغى بعد الاستلام، ولازم يتحدد مبلغ تعويض المنفّذ قبل التسوية.",
  totp_challenge_invalid: "الكود مش صح. جرّب تاني.",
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
  message: "الرسالة",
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
