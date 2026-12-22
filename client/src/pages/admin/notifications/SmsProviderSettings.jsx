import { useEffect, useState } from "react";
import { PlugZap, Save } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as notificationService from "../../../services/admin/notificationService.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton, secondaryButton } from "./styles.js";

const PROVIDERS = [
  { name: "outbox", title: "Save to outbox (testing)", text: "Nothing is sent. Each SMS is saved in server/data/outbox to check." },
  { name: "fast2sms", title: "Fast2SMS", text: "Indian numbers only, using your DLT-approved templates.", secret: "API key", help: "From Fast2SMS → Dev API." },
  { name: "msg91", title: "MSG91", text: "The wording is kept in your MSG91 account.", secret: "Auth key", help: "From MSG91 → your profile → Authkey." },
  { name: "twilio", title: "Twilio", text: "India and other countries.", secret: "Auth token", help: "From the Twilio Console's home page, next to the Account SID." },
];
const toForm = (p) => ({
  name: p.name, secret: "", senderId: p.senderId || "", entityId: p.entityId || "",
  accountSid: p.accountSid || "", from: p.from || "", redirectTo: p.redirectTo || "",
});
const toPayload = (f) => ({ ...f, secret: f.secret.trim() || null });

export const SmsProviderSettings = ({ provider, onSaved }) => {
  const { addNotification } = useApp();
  const [form, setForm] = useState(() => toForm(provider));
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null); // { ok, text }

  useEffect(() => setForm(toForm(provider)), [provider]);

  const change = (changes) => {
    setForm((f) => ({ ...f, ...changes }));
    setResult(null);
  };
  const input = (name, extra = {}) => ({
    id: `sms-${name}`, value: form[name], autoComplete: "off", className: inputClass,
    onChange: (e) => change({ [name]: e.target.value }), ...extra,
  });
  const chosen = PROVIDERS.find((p) => p.name === form.name);
  const live = form.name !== "outbox";
  const hasSaved = provider.hasSecret && provider.secretFor === form.name;
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(provider));

  const save = async (e) => {
    e.preventDefault();
    setBusy("save");
    try {
      const response = await notificationService.saveSmsProvider(toPayload(form));
      addNotification("success", response.data.message);
      onSaved(response.data.data);
    } catch (err) {
      addNotification("error", err.response?.data?.message || "The settings couldn't be saved.");
    }
    setBusy("");
  };
  const test = async () => {
    setBusy("test");
    setResult(null);
    try {
      const response = await notificationService.testSmsProvider(toPayload(form));
      setResult({ ok: true, text: response.data.data.detail });
    } catch (err) {
      setResult({ ok: false, text: err.response?.data?.message || "The connection test failed." });
    }
    setBusy("");
  };

  return (
    <form onSubmit={save} className={`${panelClass} p-5 space-y-6 max-w-3xl`}>
      {provider.secretUnreadable && (
        <p role="alert" className="px-4 py-3 rounded-xl bg-amber-50 text-amber-900 text-sm border border-amber-200">
          The saved key can't be read any more (the server's secret changed). Enter it again and save.
        </p>
      )}
      <fieldset>
        <legend className={labelClass}>How SMS are delivered</legend>
        <div className="grid sm:grid-cols-2 gap-3">
          {PROVIDERS.map((p) => (
            <label
              key={p.name}
              className={`flex gap-3 p-4 rounded-xl border cursor-pointer ${
                form.name === p.name
                  ? "border-gold-500 bg-gold-50/60 dark:bg-gold-900/20 ring-2 ring-gold-500/20"
                  : "border-stone-200 dark:border-stone-700 hover:border-stone-300"
              }`}
            >
              <input type="radio" name="sms-provider" value={p.name} checked={form.name === p.name} onChange={() => change({ name: p.name, secret: "" })} className="mt-1 accent-gold-500" />
              <span>
                <span className="block font-semibold text-sm text-stone-900 dark:text-stone-100">{p.title}</span>
                <span className="block text-xs text-stone-500 dark:text-stone-400 mt-0.5">{p.text}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {live && (
        <fieldset className="space-y-4 pt-5 border-t border-stone-200 dark:border-stone-800">
          <legend className="sr-only">{chosen.title} account</legend>
          <p className="px-4 py-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 text-xs border border-sky-200 dark:border-sky-900">
            To text Indian numbers, your business, sender ID and each message must first be approved on a telecom operator's DLT portal. Your SMS provider can guide you through it.
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            {form.name === "twilio" && (
              <div>
                <label htmlFor="sms-accountSid" className={labelClass}>Account SID</label>
                <input {...input("accountSid", { required: true, placeholder: "AC..." })} />
              </div>
            )}
            <div>
              <label htmlFor="sms-secret" className={labelClass}>{chosen.secret}</label>
              <input {...input("secret", { type: "password", autoComplete: "new-password", required: !hasSaved, placeholder: hasSaved ? "Saved. Leave empty to keep it" : "Not set" })} />
              <p className={hintClass}>{chosen.help} Stored encrypted and never shown again.</p>
            </div>
            {form.name === "twilio" && (
              <div>
                <label htmlFor="sms-from" className={labelClass}>Send from</label>
                <input {...input("from", { required: true, placeholder: "+14155550100" })} />
                <p className={hintClass}>A Twilio number, an approved sender ID, or a Messaging Service SID (MG...).</p>
              </div>
            )}
            {form.name === "fast2sms" && (
              <>
                <div>
                  <label htmlFor="sms-senderId" className={labelClass}>Sender ID</label>
                  <input {...input("senderId", { required: true, maxLength: 6, placeholder: "e.g. MYSHOP" })} />
                  <p className={hintClass}>The 3 to 6 letter header approved on DLT.</p>
                </div>
                <div>
                  <label htmlFor="sms-entityId" className={labelClass}>DLT entity ID (optional)</label>
                  <input {...input("entityId", { inputMode: "numeric", maxLength: 30 })} />
                  <p className={hintClass}>Needed unless it's saved in Fast2SMS's DLT Manager.</p>
                </div>
              </>
            )}
          </div>
          <div className="sm:w-1/2 sm:pr-2">
            <label htmlFor="sms-redirectTo" className={labelClass}>Test phone (optional)</label>
            <input {...input("redirectTo", { type: "tel", placeholder: "Your mobile number" })} />
            <p className={hintClass}>While set, every customer SMS goes here instead. Clear it to go live.</p>
          </div>
        </fieldset>
      )}

      {result && (
        <p role="status" className={`px-4 py-3 rounded-xl text-sm border ${result.ok ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"}`}>
          {result.text}
        </p>
      )}
      <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-200 dark:border-stone-800">
        <button type="submit" disabled={!dirty || !!busy} className={primaryButton}>
          <Save className="w-4 h-4" /> {busy === "save" ? "Saving..." : "Save settings"}
        </button>
        {live && form.name !== "msg91" && (
          <button type="button" onClick={test} disabled={!!busy || (!form.secret && !hasSaved)} className={secondaryButton}>
            <PlugZap className="w-4 h-4" /> {busy === "test" ? "Connecting..." : "Test connection"}
          </button>
        )}
        {dirty && <button type="button" onClick={() => change(toForm(provider))} className={secondaryButton}>Undo changes</button>}
      </div>
      {form.name === "msg91" && <p className={hintClass}>To check MSG91, save and then send yourself a test from the SMS templates tab.</p>}
    </form>
  );
};
