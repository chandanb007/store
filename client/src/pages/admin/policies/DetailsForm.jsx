import { useState } from "react";
import * as policyService from "../../../services/policyService.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";

const EMPTY = {
  businessName: "", address: "", email: "", phone: "", hours: "", gstin: "", grievanceOfficer: "", courtCity: "",
  deliveryMin: 3, deliveryMax: 5, returnDays: 7, returnPaidBy: "customer", damageDays: 2, refundDays: 7,
};

const Field = ({ label, hint, wide, children }) => (
  <label className={wide ? "sm:col-span-2" : ""}>
    <span className={labelClass}>{label}</span>
    {children}
    {hint && <span className={`${hintClass} block`}>{hint}</span>}
  </label>
);

/** The questions the standard wording is written from. */
export const DetailsForm = ({ answers, onSaved, onClose }) => {
  const [form, setForm] = useState({ ...EMPTY, ...answers });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = (name, props = {}) => (
    <input value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} className={inputClass} {...props} />
  );
  const days = (name, min) => input(name, { type: "number", min, inputMode: "numeric" });

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      return onSaved((await policyService.saveDetails(form)).data);
    } catch (err) {
      setError(err.response?.data?.message || "The details couldn't be saved. Please try again.");
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} noValidate className={`${panelClass} p-4 sm:p-5 space-y-5`}>
      <div>
        <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">Your business</h2>
        <p className={hintClass}>Shown to customers. Use the same name and address as on your bank account and registration: payment companies compare them.</p>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Registered business name" hint="Your own name if the business isn't registered.">{input("businessName", { maxLength: 120 })}</Field>
        <Field label="GSTIN (optional)">{input("gstin", { maxLength: 15 })}</Field>
        <Field label="Full address" wide><textarea rows={3} maxLength={400} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputClass} /></Field>
        <Field label="Email for customers">{input("email", { type: "email", maxLength: 254 })}</Field>
        <Field label="Phone for customers">{input("phone", { type: "tel", maxLength: 20 })}</Field>
        <Field label="Opening hours (optional)">{input("hours", { maxLength: 80, placeholder: "Mon–Sat, 10 am to 6 pm" })}</Field>
        <Field label="Person who handles complaints" hint="Online stores in India have to name a grievance officer. It can be you.">{input("grievanceOfficer", { maxLength: 80 })}</Field>
        <Field label="City whose courts settle disputes" hint="Usually where your business is.">{input("courtCity", { maxLength: 80 })}</Field>
      </div>

      <div>
        <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">Your promises</h2>
        <p className={hintClass}>These numbers are only suggestions. Enter what you can really keep to.</p>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Fastest delivery, working days">{days("deliveryMin", 1)}</Field>
        <Field label="Slowest delivery, working days">{days("deliveryMax", 1)}</Field>
        <Field label="Days to return an item" hint="0 if you don't take returns. Damaged or wrong items are always covered.">{days("returnDays", 0)}</Field>
        <Field label="Who pays for sending a return back?">
          <select value={form.returnPaidBy} disabled={Number(form.returnDays) === 0} onChange={(e) => setForm({ ...form, returnPaidBy: e.target.value })} className={inputClass}>
            <option value="customer">The customer</option>
            <option value="store">We do</option>
          </select>
        </Field>
        <Field label="Days to report a damaged item">{days("damageDays", 1)}</Field>
        <Field label="Days to pay a refund">{days("refundDays", 1)}</Field>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={primaryButton}>{busy ? "Saving…" : answers ? "Save details" : "Write my pages"}</button>
        {answers && <button type="button" onClick={onClose} className={secondaryButton}>Cancel</button>}
      </div>
    </form>
  );
};
