import { formatMoney } from "../customer/format.js";

export const TYPES = [
  { value: "PERCENTAGE", label: "Percentage off" },
  { value: "FIXED", label: "Fixed amount off" },
  { value: "FREE_SHIPPING", label: "Free delivery" },
];

const pad = (n) => String(n).padStart(2, "0");
// Dates are picked as days in the admin's own time zone.
export const toDay = (date) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const startOfDay = (day) => new Date(`${day}T00:00:00`).toISOString();
const endOfDay = (day) => new Date(`${day}T23:59:59.999`).toISOString();

export const emptyForm = () => {
  const end = new Date();
  end.setDate(end.getDate() + 30);
  return {
    code: "",
    name: "",
    description: "",
    discountType: "PERCENTAGE",
    discountValue: "",
    maximumDiscount: "",
    minimumAmount: "",
    usageLimit: "",
    usagePerUser: "1",
    startDate: toDay(new Date()),
    endDate: toDay(end),
    isEnabled: true,
    audience: "everyone",
    customers: [],
  };
};

const text = (value) => (value ? String(value) : "");

export const formFromCoupon = (coupon) => ({
  code: coupon.code,
  name: coupon.name,
  description: coupon.description ?? "",
  discountType: coupon.discountType,
  discountValue: text(coupon.discountValue),
  maximumDiscount: text(coupon.maximumDiscount),
  minimumAmount: text(coupon.minimumAmount),
  usageLimit: text(coupon.usageLimit),
  usagePerUser: text(coupon.usagePerUser),
  startDate: toDay(coupon.startDate),
  endDate: toDay(coupon.endDate),
  isEnabled: coupon.isEnabled,
  audience: coupon.customers.length ? "chosen" : "everyone",
  customers: coupon.customers,
});

const isWhole = (value) => /^\d+$/.test(value.trim());

export const validateForm = (form, { checkCode = true } = {}) => {
  const errors = {};
  if (checkCode && !/^[A-Z0-9_-]{3,40}$/.test(form.code)) errors.code = "Use 3 to 40 letters, numbers, - or _.";
  if (!form.name.trim()) errors.name = "Enter a name.";
  if (form.discountType !== "FREE_SHIPPING") {
    const value = Number(form.discountValue);
    if (!isWhole(form.discountValue) || value < 1) errors.discountValue = "Enter a whole number of 1 or more.";
    else if (form.discountType === "PERCENTAGE" && value > 100) errors.discountValue = "A percentage can't be more than 100.";
  }
  const optional = ["minimumAmount", "usageLimit", "usagePerUser"];
  if (form.discountType === "PERCENTAGE") optional.push("maximumDiscount");
  for (const field of optional) {
    if (form[field].trim() && (!isWhole(form[field]) || Number(form[field]) < 1)) {
      errors[field] = "Enter a whole number of 1 or more, or leave it empty.";
    }
  }
  if (!form.startDate) errors.startDate = "Choose a start date.";
  if (!form.endDate) errors.endDate = "Choose an end date.";
  else if (form.startDate && form.endDate < form.startDate) errors.endDate = "The end date can't be before the start date.";
  if (form.audience === "chosen" && form.customers.length === 0) errors.customers = "Add at least one customer, or choose Everyone.";
  return errors;
};

const numberOrNull = (value) => (value.trim() ? Number(value) : null);

export const toPayload = (form) => ({
  code: form.code,
  name: form.name.trim(),
  description: form.description.trim() || null,
  discountType: form.discountType,
  discountValue: form.discountType === "FREE_SHIPPING" ? 0 : Number(form.discountValue),
  maximumDiscount: form.discountType === "PERCENTAGE" ? numberOrNull(form.maximumDiscount) : null,
  minimumAmount: numberOrNull(form.minimumAmount),
  usageLimit: numberOrNull(form.usageLimit),
  usagePerUser: numberOrNull(form.usagePerUser),
  startDate: startOfDay(form.startDate),
  endDate: endOfDay(form.endDate),
  isEnabled: form.isEnabled,
  userIds: form.audience === "chosen" ? form.customers.map((c) => c.id) : [],
});

// Only what the admin changed, so untouched fields are never rewritten.
export const changesOnly = (form, original) => {
  const next = toPayload(form);
  const before = toPayload(original);
  return Object.fromEntries(
    Object.entries(next).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key])),
  );
};

export const describeDiscount = ({ discountType, discountValue, maximumDiscount }) => {
  if (discountType === "FREE_SHIPPING") return "Free delivery";
  if (discountType === "FIXED") return `${formatMoney(discountValue)} off`;
  return `${discountValue}% off${maximumDiscount ? `, up to ${formatMoney(maximumDiscount)}` : ""}`;
};
