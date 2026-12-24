import { useEffect, useRef, useState } from "react";
import { Loader2, Wand2, X } from "lucide-react";
import * as couponService from "../../../services/admin/couponService.js";
import { CustomerPicker } from "./CustomerPicker.jsx";
import { TYPES, changesOnly, emptyForm, formFromCoupon, toPayload, validateForm } from "./couponForm.js";

const inputClass =
  "w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-sm font-normal text-stone-900 dark:text-stone-100 placeholder:text-stone-500 outline-none focus:ring-2 focus:ring-gold-500/30 focus:border-gold-500 disabled:bg-stone-100 dark:disabled:bg-stone-800 disabled:cursor-not-allowed";
const sectionClass = "grid sm:grid-cols-2 gap-4 pt-5 border-t border-stone-200 dark:border-stone-800";

const Field = ({ label, hint, error, children, className = "" }) => (
  <label className={`block text-sm font-semibold text-stone-700 dark:text-stone-200 space-y-1 ${className}`}>
    <span>{label}</span>
    {children}
    {error
      ? <span role="alert" className="block text-xs font-normal text-red-700 dark:text-red-400">{error}</span>
      : hint && <span className="block text-xs font-normal text-stone-500 dark:text-stone-400">{hint}</span>}
  </label>
);

const randomCode = () => {
  // No 0/O or 1/I, so the code is easy to read out.
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => letters[n % letters.length]).join("");
};

// Add (no couponId) or edit a coupon.
export const CouponEditor = ({ couponId, onClose, onSaved }) => {
  const [coupon, setCoupon] = useState(null);
  const [original, setOriginal] = useState(null);
  const [form, setForm] = useState(() => (couponId ? null : emptyForm()));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const panel = useRef(null);

  useEffect(() => {
    if (!couponId) return;
    let stale = false;
    couponService.getCoupon(couponId).then(
      (response) => {
        if (stale) return;
        const loaded = formFromCoupon(response.data.data);
        setCoupon(response.data.data);
        setOriginal(loaded);
        setForm(loaded);
      },
      (err) => {
        if (!stale) setMessage(err.response?.data?.message || "The coupon couldn't be loaded.");
      },
    );
    return () => {
      stale = true;
    };
  }, [couponId]);

  // Move the keyboard into the window, and back to the button afterwards.
  useEffect(() => {
    const opener = document.activeElement;
    panel.current?.focus();
    return () => opener?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, onClose]);

  const change = (patch) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => !(key in patch))));
    setMessage("");
  };
  const input = (name) => ({
    value: form[name],
    onChange: (e) => change({ [name]: e.target.value }),
    "aria-invalid": Boolean(errors[name]),
    className: inputClass,
  });

  const locked = Boolean(coupon?.isUsed);

  const save = async (e) => {
    e.preventDefault();
    // Codes made before today's rules (e.g. "GET10%") stay valid until changed.
    const found = validateForm(form, { checkCode: form.code !== original?.code });
    setErrors(found);
    if (Object.keys(found).length) {
      setMessage("Please check the marked fields.");
      return;
    }
    const payload = couponId ? changesOnly(form, original) : toPayload(form);
    if (Object.keys(payload).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      await (couponId ? couponService.updateCoupon(couponId, payload) : couponService.createCoupon(payload));
      onSaved(couponId ? "Coupon updated." : `Coupon ${form.code} created.`);
    } catch (err) {
      setMessage(err.response?.data?.message || "The coupon couldn't be saved.");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-start sm:items-center justify-center sm:p-4">
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="coupon-title"
        className="w-full max-w-2xl h-full sm:h-auto sm:max-h-[90vh] flex flex-col sm:rounded-2xl bg-white dark:bg-stone-900 dark:[color-scheme:dark] shadow-xl outline-none"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-stone-800">
          <h2 id="coupon-title" className="font-serif text-lg font-bold text-stone-900 dark:text-white break-all">
            {couponId ? `Edit ${coupon?.code ?? "coupon"}` : "New coupon"}
          </h2>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="p-1.5 rounded-full text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!form && (
          <p role={message ? "alert" : "status"} className="p-10 text-center text-sm text-stone-600 dark:text-stone-300">
            {message || "Loading coupon..."}
          </p>
        )}

        {form && (
          <form onSubmit={save} noValidate className="flex flex-col min-h-0 flex-1">
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {locked && (
                <p className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-sm text-amber-900 dark:text-amber-200">
                  Used {coupon.usedCount} {coupon.usedCount === 1 ? "time" : "times"}. The code, discount, minimum order and start date can't change any more.
                </p>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Field label="Code" error={errors.code} hint="What shoppers type in their cart.">
                    <input
                      {...input("code")}
                      disabled={locked}
                      maxLength={40}
                      autoComplete="off"
                      onChange={(e) => change({ code: e.target.value.toUpperCase().replace(/\s/g, "") })}
                      placeholder="WELCOME10"
                    />
                  </Field>
                  {!locked && (
                    <button type="button" onClick={() => change({ code: randomCode() })} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-gold-700 dark:text-gold-400 hover:underline cursor-pointer">
                      <Wand2 className="w-3 h-3" /> Make one for me
                    </button>
                  )}
                </div>
                <Field label="Name" error={errors.name} hint="Shown in the cart and on the order.">
                  <input {...input("name")} maxLength={100} placeholder="Welcome offer" />
                </Field>
                <Field label="Description (optional)" error={errors.description} className="sm:col-span-2">
                  <textarea {...input("description")} maxLength={500} rows={2} />
                </Field>
              </div>

              <div className={sectionClass}>
                <Field label="Discount">
                  <select {...input("discountType")} disabled={locked}>
                    {TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </select>
                </Field>
                {form.discountType !== "FREE_SHIPPING" && (
                  <Field label={form.discountType === "PERCENTAGE" ? "Percent off (%)" : "Amount off (₹)"} error={errors.discountValue}>
                    <input {...input("discountValue")} disabled={locked} inputMode="numeric" maxLength={7} placeholder={form.discountType === "PERCENTAGE" ? "10" : "500"} />
                  </Field>
                )}
                {form.discountType === "PERCENTAGE" && (
                  <Field label="Most it can take off (₹)" error={errors.maximumDiscount} hint="Empty means no maximum.">
                    <input {...input("maximumDiscount")} disabled={locked} inputMode="numeric" maxLength={7} />
                  </Field>
                )}
                <Field label="Minimum order (₹)" error={errors.minimumAmount} hint="Empty means any order.">
                  <input {...input("minimumAmount")} disabled={locked} inputMode="numeric" maxLength={7} />
                </Field>
              </div>

              <div className={sectionClass}>
                <Field label="Starts" error={errors.startDate}>
                  <input type="date" {...input("startDate")} disabled={locked} />
                </Field>
                <Field label="Ends" error={errors.endDate} hint="Works until the end of this day.">
                  <input type="date" {...input("endDate")} min={form.startDate} />
                </Field>
                <Field label="Total uses" error={errors.usageLimit} hint="Empty means no limit.">
                  <input {...input("usageLimit")} inputMode="numeric" maxLength={7} />
                </Field>
                <Field label="Uses per customer" error={errors.usagePerUser} hint="Empty means no limit.">
                  <input {...input("usagePerUser")} inputMode="numeric" maxLength={4} />
                </Field>
              </div>

              <div role="radiogroup" aria-labelledby="coupon-audience" className="pt-5 border-t border-stone-200 dark:border-stone-800 space-y-3">
                <p id="coupon-audience" className="text-sm font-semibold text-stone-700 dark:text-stone-200">Who can use it</p>
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  {[["everyone", "Everyone"], ["chosen", "Only customers I choose"]].map(([value, label]) => (
                    <label key={value} className="inline-flex items-center gap-2 text-sm text-stone-700 dark:text-stone-200 cursor-pointer">
                      <input
                        type="radio"
                        name="audience"
                        checked={form.audience === value}
                        onChange={() => change({ audience: value, customers: form.customers })}
                        className="accent-gold-600"
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {form.audience === "chosen" && (
                  <CustomerPicker customers={form.customers} onChange={(customers) => change({ customers })} inputClass={inputClass} />
                )}
                {errors.customers && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{errors.customers}</p>}
              </div>

              <label className="flex items-center gap-2 pt-5 border-t border-stone-200 dark:border-stone-800 text-sm font-semibold text-stone-700 dark:text-stone-200 cursor-pointer">
                <input type="checkbox" checked={form.isEnabled} onChange={(e) => change({ isEnabled: e.target.checked })} className="w-4 h-4 accent-gold-600" />
                Switched on
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-4 border-t border-stone-200 dark:border-stone-800">
              {message && <p role="alert" className="mr-auto text-sm text-red-700 dark:text-red-400">{message}</p>}
              <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-sm font-semibold text-stone-700 dark:text-stone-200 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gold-500 hover:bg-gold-600 text-stone-950 text-sm font-semibold cursor-pointer disabled:opacity-60">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {couponId ? "Save changes" : "Create coupon"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
