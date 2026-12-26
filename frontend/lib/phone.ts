/**
 * Egyptian mobile numbers, accepted the way people actually type them.
 *
 * Stored numbers are E.164 (+201012345678); the interface asks for the local
 * shape (01012345678) but must also take +20…, 0020…, 20… and bare 1… without
 * failing. Everything is normalised to the local shape before it is sent, so
 * the API always receives something it can store.
 */

export type PhoneCheck =
  | { ok: true; local: string; e164: string }
  | { ok: false; message: string };

const NATIONAL = /^1[0125]\d{8}$/;

export function normalizeEgyptPhone(raw: string): PhoneCheck {
  const text = (raw ?? "").trim();
  const digits = text.replace(/\D/g, "");
  if (!digits) {
    return { ok: false, message: "اكتب رقم الموبايل الأول." };
  }

  let national = digits;
  if (text.startsWith("+") || digits.startsWith("00")) {
    national = digits.replace(/^00/, "");
  }
  if (national.startsWith("20")) {
    national = national.slice(2);
  }
  if (national.startsWith("0")) {
    national = national.slice(1);
  }

  if (!NATIONAL.test(national)) {
    return {
      ok: false,
      message: "رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.",
    };
  }
  return { ok: true, local: `0${national}`, e164: `+20${national}` };
}
