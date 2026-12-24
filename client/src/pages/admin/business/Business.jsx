import { useEffect, useState } from "react";
import { ReceiptIndianRupee } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as businessService from "../../../services/businessService.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton } from "../notifications/styles.js";

const messageOf = (err) => err.response?.data?.message || "The connection was lost. Please try again.";
const Field = ({ label, hint, wide, children }) => (
  <label className={wide ? "sm:col-span-2" : ""}>
    <span className={labelClass}>{label}</span>
    {children}
    {hint && <span className={`${hintClass} block`}>{hint}</span>}
  </label>
);
const Heading = ({ title, children }) => (
  <div>
    <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">{title}</h2>
    <p className={hintClass}>{children}</p>
  </div>
);
const toForm = (details) => ({ ...details, defaultRate: details.defaultRate ?? "" });

/** What is printed on invoices, and the GST settings. */
export const Business = () => {
  const { addNotification } = useApp();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [rows, setRows] = useState({}); // changed categories: { id: { gstRate, hsnCode } }
  const [error, setError] = useState("");
  const [problem, setProblem] = useState({});
  const [busy, setBusy] = useState("");

  useEffect(() => {
    businessService.getOverview().then((r) => { setData(r.data.data); setForm(toForm(r.data.data.details)); }).catch((err) => setError(messageOf(err)));
  }, []);
  if (error) return <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p>;
  if (!data) return <p role="status" className="text-sm text-stone-500 dark:text-stone-400">Loading…</p>;

  const save = async (part, request, after) => {
    if (busy) return;
    setBusy(part);
    setProblem({});
    try {
      const { data: reply } = await request();
      setData(reply.data);
      after(reply.data);
      addNotification("success", reply.message);
    } catch (err) {
      setProblem({ [part]: messageOf(err) });
    }
    setBusy("");
  };
  const input = (name, props = {}) => <input value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} className={inputClass} {...props} />;
  const setRow = (category, change) => setRows({ ...rows, [category.id]: { gstRate: category.gstRate ?? "", hsnCode: category.hsnCode ?? "", ...rows[category.id], ...change } });
  const changed = Object.keys(rows).length;
  const alert = (part) => problem[part] && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{problem[part]}</p>;

  return (
    <div className="max-w-4xl space-y-4 text-sm text-stone-700 dark:text-stone-300">
      <div>
        <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2"><ReceiptIndianRupee className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Invoices & GST</h1>
        <p>These details are printed on every invoice and at the bottom of your emails.</p>
      </div>
      {!data.saved && <p className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900">Your invoices still use sample details. Check everything below and save it.</p>}

      <form noValidate onSubmit={(e) => { e.preventDefault(); save("details", () => businessService.saveDetails(form), (next) => setForm(toForm(next.details))); }} className={`${panelClass} p-4 sm:p-5 space-y-5`}>
        <Heading title="Your business">As on your registration.</Heading>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Business name">{input("name", { maxLength: 120 })}</Field>
          <Field label="State" hint="Decides which GST an order gets.">
            <select value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className={inputClass}>
              <option value="">Choose your state</option>
              {data.states.map((state) => <option key={state}>{state}</option>)}
            </select>
          </Field>
          <Field label="Address, with city and PIN code" hint="Customers also send returns here." wide><textarea rows={3} maxLength={400} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputClass} /></Field>
          <Field label="Email">{input("email", { type: "email", maxLength: 254 })}</Field>
          <Field label="Phone">{input("phone", { type: "tel", maxLength: 20 })}</Field>
          <Field label="Who signs invoices (optional)">{input("signatory", { maxLength: 80 })}</Field>
          <Field label="Note on invoices (optional)" hint="Make sure it says the same as your refund policy." wide><textarea rows={2} maxLength={500} value={form.invoiceNote} onChange={(e) => setForm({ ...form, invoiceNote: e.target.value })} className={inputClass} /></Field>
        </div>

        <Heading title="GST">Your prices are taken as including GST, so customers pay the same as before. Only new orders are affected.</Heading>
        <label className="flex items-center gap-2 font-semibold text-stone-900 dark:text-stone-100 cursor-pointer">
          <input type="checkbox" checked={form.gstRegistered} onChange={(e) => setForm({ ...form, gstRegistered: e.target.checked })} className="w-4 h-4 accent-gold-600" />
          My business is GST-registered
        </label>
        {form.gstRegistered && (
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="GSTIN" hint="The 15 characters on your GST certificate.">{input("gstin", { maxLength: 15, autoCapitalize: "characters" })}</Field>
            <Field label="Usual GST rate" hint="For products and categories without their own rate.">
              <select value={form.defaultRate} onChange={(e) => setForm({ ...form, defaultRate: e.target.value })} className={inputClass}>
                <option value="">Choose a rate</option>
                {data.rates.map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
              </select>
            </Field>
            <p className={`${hintClass} sm:col-span-2`}>If you're in the composition scheme, leave this off and ask your accountant: those invoices don't charge GST.</p>
          </div>
        )}
        {alert("details")}
        <button type="submit" disabled={Boolean(busy)} className={primaryButton}>{busy === "details" ? "Saving…" : "Save details"}</button>
      </form>

      {data.details.gstRegistered && (
        <form noValidate onSubmit={(e) => { e.preventDefault(); save("categories", () => businessService.saveCategories(Object.entries(rows).map(([id, row]) => ({ id: Number(id), ...row }))), () => setRows({})); }} className={`${panelClass} p-4 sm:p-5 space-y-4`}>
          <Heading title="Rates and HSN codes by category">A product can have its own under "More details" on its page. Ask your accountant if you're not sure of a code or rate.</Heading>
          <p>
            {data.withoutRate ? `${data.withoutRate} of ${data.products} products use your usual rate of ${data.details.defaultRate}%.` : "Every product has a rate."}{" "}
            {data.withoutHsn ? `${data.withoutHsn} have no HSN code.` : "Every product has an HSN code."}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem]">
              <thead><tr className="text-left text-xs"><th className="py-2 pr-3">Category</th><th className="py-2 pr-3 w-40">GST rate</th><th className="py-2 w-40">HSN code</th></tr></thead>
              <tbody>
                {data.categories.map((category) => {
                  const row = rows[category.id] ?? { gstRate: category.gstRate ?? "", hsnCode: category.hsnCode ?? "" };
                  return (
                    <tr key={category.id} className="border-t border-stone-200 dark:border-stone-800">
                      <td className="py-2 pr-3"><span className="font-semibold text-stone-900 dark:text-stone-100 capitalize">{category.name}</span> <span className="text-xs">{category.products} product{category.products === 1 ? "" : "s"}</span></td>
                      <td className="py-2 pr-3">
                        <select aria-label={`GST rate for ${category.name}`} value={row.gstRate} onChange={(e) => setRow(category, { gstRate: e.target.value })} className={inputClass}>
                          <option value="">Usual ({data.details.defaultRate}%)</option>
                          {data.rates.map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
                        </select>
                      </td>
                      <td className="py-2"><input aria-label={`HSN code for ${category.name}`} inputMode="numeric" maxLength={8} value={row.hsnCode} placeholder="4, 6 or 8 digits" onChange={(e) => setRow(category, { hsnCode: e.target.value })} className={inputClass} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {alert("categories")}
          <button type="submit" disabled={Boolean(busy) || !changed} className={primaryButton}>{busy === "categories" ? "Saving…" : changed ? `Save ${changed} categor${changed === 1 ? "y" : "ies"}` : "Save"}</button>
        </form>
      )}
    </div>
  );
};
