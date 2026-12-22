/**
 * A phone number as +<country><number>, or null when it can't be a mobile.
 * Numbers without a country code are taken as Indian mobiles.
 */
const normalizePhone = (input) => {
  const text = String(input ?? "").trim();
  if (!text || /[^\d+\s().-]/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  if (text.startsWith("+") && !digits.startsWith("91")) return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  const local = digits.replace(/^(?:0|91)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(local) ? `+91${local}` : null;
};

module.exports = { normalizePhone };
