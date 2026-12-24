import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CreditCard, Loader2 } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as paymentService from "../../../services/adminPaymentService.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton } from "../notifications/styles.js";

const messageOf = (err) => err.response?.data?.message || "The connection was lost. Please try again.";
const toForm = ({ cod, online, keyId }) => ({ cod, online, keyId, keySecret: "", webhookSecret: "" });
const MODES = {
  test: ["Test mode", "No real money is taken. Customers can place orders without paying for real, so don't ship them.", "border-amber-300 bg-amber-50 text-amber-900"],
  live: ["Live", "Customers pay with real money.", "border-emerald-300 bg-emerald-50 text-emerald-900"],
};

/** Which ways to pay the checkout offers, and the Razorpay keys. */
export const Payments = () => {
  const { addNotification } = useApp();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    paymentService.getSettings().then((r) => { setData(r.data.data); setForm(toForm(r.data.data)); }).catch((err) => setError(messageOf(err)));
  }, []);
  if (error) return <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p>;
  if (!data) return <p role="status" className="text-sm text-stone-500 dark:text-stone-400">Loading…</p>;

  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      const { data: reply } = await paymentService.saveSettings(form);
      setData(reply.data);
      setForm(toForm(reply.data));
      addNotification("success", reply.message);
    } catch (err) {
      setProblem(messageOf(err));
    }
    setBusy(false);
  };
  const set = (change) => setForm({ ...form, ...change });
  const toggle = (name, label, hint) => (
    <label className="flex items-start gap-3 cursor-pointer">
      <input type="checkbox" checked={form[name]} onChange={(e) => set({ [name]: e.target.checked })} className="mt-0.5 w-4 h-4 accent-gold-600" />
      <span><span className="block font-semibold text-stone-900 dark:text-stone-100">{label}</span><span className={`${hintClass} block`}>{hint}</span></span>
    </label>
  );
  const secret = (name, label, saved, hint) => (
    <label>
      <span className={labelClass}>{label}</span>
      <input type="password" autoComplete="new-password" maxLength={200} value={form[name]} placeholder={saved ? "Saved. Leave empty to keep it" : ""} onChange={(e) => set({ [name]: e.target.value })} className={inputClass} />
      <span className={`${hintClass} block`}>{hint}</span>
    </label>
  );
  const mode = data.online && MODES[data.mode];

  return (
    <div className="max-w-3xl space-y-4 text-sm text-stone-700 dark:text-stone-300">
      <div>
        <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2"><CreditCard className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Payments</h1>
        <p>How customers can pay at checkout.</p>
      </div>
      {mode && <p className={`p-3 rounded-xl border ${mode[2]}`}><strong>{mode[0]}.</strong> {mode[1]}</p>}
      {data.unreadable && <p role="alert" className="p-3 rounded-xl border border-red-300 bg-red-50 text-red-900">The saved secret can't be read any more, so online payment is off. Enter it again.</p>}

      <form noValidate onSubmit={save} className={`${panelClass} p-4 sm:p-5 space-y-5`}>
        {toggle("cod", "Cash on delivery", "Customers pay when the order arrives.")}
        {toggle("online", "Online payment with Razorpay", "UPI, cards, net banking and wallets. Orders not paid within 30 minutes are cancelled by themselves.")}
        <div className="grid sm:grid-cols-2 gap-3">
          <label>
            <span className={labelClass}>Key ID</span>
            <input autoComplete="off" spellCheck={false} maxLength={60} value={form.keyId} placeholder="rzp_test_…" onChange={(e) => set({ keyId: e.target.value })} className={inputClass} />
            <span className={`${hintClass} block`}>In Razorpay: Account & Settings, API keys. Start with the test keys.</span>
          </label>
          {secret("keySecret", "Key secret", data.hasSecret, "Shown once when you make the key. Stored encrypted.")}
        </div>
        <div className="space-y-3 pt-4 border-t border-stone-200 dark:border-stone-800">
          <div>
            <h2 className="font-semibold text-stone-900 dark:text-stone-100">Webhook (once your store is on the internet)</h2>
            <p className={hintClass}>Razorpay then tells the store about payments at once. Without it, the store asks Razorpay every minute, which also works.</p>
          </div>
          <p>In Razorpay, add a webhook for <span className="font-mono text-xs break-all">{data.webhookUrl ?? "https://your-server-address/api/payments/webhook"}</span> with the events payment.captured, order.paid, refund.processed and refund.failed.</p>
          <div className="sm:w-1/2">{secret("webhookSecret", "Webhook secret (optional)", data.hasWebhookSecret, "The secret you chose for the webhook.")}</div>
        </div>
        {problem && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{problem}</p>}
        <button type="submit" disabled={busy} className={primaryButton}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? "Checking…" : "Save"}</button>
      </form>
      <p>After switching online payment on or off, publish your <Link to="/admin/policies" className="font-semibold underline">policy pages</Link> again: they say how customers pay and get refunds.</p>
    </div>
  );
};
