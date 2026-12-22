import { useRef, useState } from "react";
import { RotateCcw, Save, Send } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as notificationService from "../../../services/admin/notificationService.js";
import { measureSms } from "./smsLength.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton, secondaryButton } from "./styles.js";

const PLACEHOLDER_HELP = {
  storeName: "Your store's name",
  firstName: "Customer's first name",
  storeLink: "Your store's address",
  orderNumber: "e.g. ORD00001234",
  total: "Order total, e.g. Rs.4,597",
  itemCount: "Number of items",
  paymentMethod: "e.g. Cash on delivery",
  trackingLink: "Link to track the order (long)",
};
const pick = (t) => ({ enabled: t.enabled, message: t.message, templateId: t.templateId });
const NEEDS_ID = { fast2sms: "DLT template ID", msg91: "MSG91 template ID" };

/** Edits one SMS, with a preview and a count of how many SMS it uses. */
export const SmsTemplateEditor = ({ template, sample, providerName, channelOn, onSaved }) => {
  const { addNotification } = useApp();
  const [form, setForm] = useState(() => pick(template));
  const [busy, setBusy] = useState("");
  const [testTo, setTestTo] = useState("");
  const box = useRef(null);

  const saved = pick(template);
  const dirty = form.message !== saved.message || form.templateId !== saved.templateId;
  const text = form.message.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, name) => (template.placeholders.includes(name) ? sample[name] : all));
  const size = measureSms(text);
  const change = (changes) => setForm((f) => ({ ...f, ...changes }));

  const insert = (name) => {
    const el = box.current;
    const token = `{{${name}}}`;
    const start = el?.selectionStart ?? form.message.length;
    const end = el?.selectionEnd ?? start;
    change({ message: form.message.slice(0, start) + token + form.message.slice(end) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const run = async (kind, action) => {
    setBusy(kind);
    try {
      await action();
    } catch (err) {
      addNotification("error", err.response?.data?.message || "Something went wrong.");
    }
    setBusy("");
  };
  const save = () =>
    run("save", async () => {
      const response = await notificationService.saveSmsTemplate(template.key, { ...form, enabled: template.enabled });
      addNotification("success", response.data.message);
      onSaved(response.data.data);
      setForm(pick(response.data.data));
    });
  // Saves only the switch: unsaved wording stays in the form.
  const toggle = () =>
    run("save", async () => {
      const response = await notificationService.saveSmsTemplate(template.key, { ...saved, enabled: !template.enabled });
      addNotification("success", `${template.name} SMS switched ${response.data.data.enabled ? "on" : "off"}.`);
      onSaved(response.data.data);
    });
  const reset = () =>
    run("reset", async () => {
      const response = await notificationService.resetSmsTemplate(template.key);
      addNotification("success", response.data.message);
      onSaved(response.data.data);
      setForm(pick(response.data.data));
    });
  const test = () =>
    run("test", async () => {
      const response = await notificationService.sendTestSms(template.key, testTo);
      addNotification("success", response.data.message);
    });

  return (
    <div className="grid xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-4 items-start">
      <form className={`${panelClass} p-5 space-y-4`} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-white">{template.name}</h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">Sent when: {template.when.toLowerCase()}.</p>
          </div>
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-stone-700 dark:text-stone-200 cursor-pointer select-none">
            <input type="checkbox" role="switch" checked={template.enabled} onChange={toggle} disabled={!!busy} className="w-4 h-4 accent-gold-500 cursor-pointer" />
            {template.enabled ? "On" : "Off: not sent"}
          </label>
        </div>
        {!channelOn && (
          <p className="px-3 py-2 rounded-lg bg-stone-100 dark:bg-stone-800 text-xs text-stone-700 dark:text-stone-300">
            SMS notifications are off, so customers don't get this. You can still edit it and send yourself a test.
          </p>
        )}

        <div>
          <label htmlFor="sms-message" className={labelClass}>Message</label>
          <textarea id="sms-message" ref={box} rows={5} maxLength={480} required value={form.message} onChange={(e) => change({ message: e.target.value })} className={inputClass} />
          {providerName === "msg91" && (
            <p className={hintClass}>MSG91 sends the wording saved in your MSG91 account. Keep this copy the same, and name the variables there exactly like the placeholders here (e.g. firstName).</p>
          )}
          {providerName === "fast2sms" && <p className={hintClass}>This must match your DLT-approved template exactly, or the SMS will be refused.</p>}
        </div>

        <div>
          <p className={labelClass}>Insert a placeholder</p>
          <div className="flex flex-wrap gap-1.5">
            {template.placeholders.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => insert(p)}
                title={PLACEHOLDER_HELP[p]}
                className="px-2 py-1 rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono text-xs text-stone-700 dark:text-stone-200 hover:border-gold-500 cursor-pointer"
              >
                {`{{${p}}}`}
              </button>
            ))}
          </div>
        </div>

        {providerName !== "twilio" && (
          <div>
            <label htmlFor="sms-template-id" className={labelClass}>
              {NEEDS_ID[providerName] ?? "Template ID"} {providerName === "msg91" ? "(required)" : "(optional)"}
            </label>
            <input id="sms-template-id" value={form.templateId} maxLength={60} autoComplete="off" onChange={(e) => change({ templateId: e.target.value.trim() })} className={inputClass} />
            <p className={hintClass}>
              {providerName === "msg91"
                ? "From MSG91 → SMS → Templates. Without it, this SMS can't be sent."
                : providerName === "fast2sms"
                  ? "Needed unless the template is saved in Fast2SMS's DLT Manager."
                  : "The ID your SMS provider or DLT gives this message."}
            </p>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-200 dark:border-stone-800">
          <button type="submit" disabled={!dirty || !!busy} className={primaryButton}>
            <Save className="w-4 h-4" /> {busy === "save" ? "Saving..." : "Save"}
          </button>
          {dirty && <button type="button" onClick={() => setForm(saved)} className={secondaryButton}>Undo changes</button>}
          <button type="button" onClick={reset} disabled={!!busy || !template.customized} className={secondaryButton}>
            <RotateCcw className="w-4 h-4" /> Reset to default
          </button>
        </div>
      </form>

      <div className="space-y-4">
        <section className={`${panelClass} p-5`} aria-label="Preview">
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-3">Preview</p>
          <p className="max-w-xs px-4 py-3 rounded-2xl rounded-bl-sm bg-stone-100 dark:bg-stone-800 text-sm leading-relaxed text-stone-900 dark:text-stone-100 whitespace-pre-wrap break-words">{text}</p>
          <p className="mt-3 text-xs text-stone-600 dark:text-stone-300">
            {size.length} characters: charged as <strong>{size.parts} SMS</strong> with these sample details.
          </p>
          {!size.plain && <p className={hintClass}>It contains special characters (such as ₹, emoji or Hindi), so only 70 fit in one SMS instead of 160.</p>}
        </section>
        <section className={`${panelClass} p-5`}>
          <label htmlFor="sms-test-to" className={labelClass}>Send a test SMS</label>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); test(); }}>
            <input id="sms-test-to" type="tel" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="Your mobile number" className={inputClass} />
            <button type="submit" disabled={!!busy || !testTo.trim() || dirty} className={secondaryButton}>
              <Send className="w-4 h-4" /> {busy === "test" ? "Sending..." : "Send"}
            </button>
          </form>
          <p className={hintClass}>{dirty ? "Save your changes first: the test uses the saved wording." : "Uses made-up order details. Your provider charges for it as usual."}</p>
        </section>
      </div>
    </div>
  );
};
