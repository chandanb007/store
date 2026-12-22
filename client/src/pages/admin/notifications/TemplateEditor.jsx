import { useEffect, useRef, useState } from "react";
import { RotateCcw, Save, Send } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as notificationService from "../../../services/admin/notificationService.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton, secondaryButton } from "./styles.js";

const FIELDS = [
  { name: "subject", label: "Subject line", max: 200 },
  { name: "heading", label: "Heading", max: 200 },
  { name: "message", label: "Message", max: 3000, multiline: true },
  { name: "button", label: "Button text", max: 40 },
];
const PLACEHOLDER_HELP = {
  storeName: "Your store's name",
  firstName: "Customer's first name",
  email: "Customer's email",
  orderNumber: "e.g. ORD00001234",
  total: "Order total, e.g. ₹4,597",
  itemCount: "Number of items",
  paymentMethod: "e.g. Cash on delivery",
};
const pick = (t) => ({ enabled: t.enabled, subject: t.subject, heading: t.heading, message: t.message, button: t.button });

/** Edits one email's wording, with a live preview of the finished email. */
export const TemplateEditor = ({ template, adminEmail, onSaved }) => {
  const { addNotification } = useApp();
  const [form, setForm] = useState(() => pick(template));
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState("");
  const [busy, setBusy] = useState("");
  const [testTo, setTestTo] = useState(adminEmail || "");
  const [focused, setFocused] = useState("message");
  const refs = useRef({});
  const latest = useRef(0);

  // A different email was picked: start from its saved wording.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setForm(pick(template)), [template.key]);

  const dirty = JSON.stringify(form) !== JSON.stringify(pick(template));
  const isDefault = FIELDS.every((f) => form[f.name] === template.defaults[f.name]);

  // Preview the unsaved wording, a moment after typing stops.
  useEffect(() => {
    const request = ++latest.current;
    const timer = setTimeout(async () => {
      try {
        const { enabled, ...wording } = form;
        const response = await notificationService.previewTemplate(template.key, wording);
        if (request !== latest.current) return;
        setPreview(response.data.data);
        setPreviewError("");
      } catch (err) {
        if (request === latest.current) setPreviewError(err.response?.data?.message || "The preview couldn't be made.");
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [form, template.key]);

  const change = (name, value) => setForm((f) => ({ ...f, [name]: value }));

  // Puts {{name}} where the cursor is in the field last used.
  const insert = (placeholder) => {
    const name = focused;
    const el = refs.current[name];
    const token = `{{${placeholder}}}`;
    const value = form[name] ?? "";
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    change(name, value.slice(0, start) + token + value.slice(end));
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

  const save = (next = form) =>
    run("save", async () => {
      const response = await notificationService.saveTemplate(template.key, next);
      addNotification("success", response.data.message);
      onSaved(response.data.data);
      setForm(pick(response.data.data));
    });
  const toggle = () => {
    const next = { ...pick(template), enabled: !template.enabled };
    // Switching on or off saves at once, but never someone's unsaved edits.
    run("save", async () => {
      const response = await notificationService.saveTemplate(template.key, next);
      addNotification("success", `${template.name} switched ${next.enabled ? "on" : "off"}.`);
      onSaved(response.data.data);
      setForm((f) => ({ ...f, enabled: next.enabled }));
    });
  };
  const reset = () =>
    run("reset", async () => {
      const response = await notificationService.resetTemplate(template.key);
      addNotification("success", response.data.message);
      onSaved(response.data.data);
      setForm(pick(response.data.data));
    });
  const test = () =>
    run("test", async () => {
      if (dirty) throw { response: { data: { message: "Save your changes first: the test uses the saved wording." } } };
      const response = await notificationService.sendTest(template.key, testTo);
      addNotification("success", response.data.message);
    });

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-4">
      <form
        className={`${panelClass} p-5 space-y-4`}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-white">{template.name}</h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">Sent when: {template.when.toLowerCase()}.</p>
          </div>
          {template.required ? (
            <span className="text-xs font-semibold text-stone-500 dark:text-stone-400" title="Customers need it to get back into their accounts">
              Always on
            </span>
          ) : (
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-stone-700 dark:text-stone-200 cursor-pointer select-none">
            <input
              type="checkbox"
              role="switch"
              checked={template.enabled}
              onChange={toggle}
              disabled={busy === "save"}
              className="w-4 h-4 accent-gold-500 cursor-pointer"
            />
            {template.enabled ? "On" : "Off: not sent"}
          </label>
          )}
        </div>

        {FIELDS.map((field) => {
          const props = {
            id: `tpl-${field.name}`,
            ref: (el) => (refs.current[field.name] = el),
            value: form[field.name],
            maxLength: field.max,
            onChange: (e) => change(field.name, e.target.value),
            onFocus: () => setFocused(field.name),
            className: inputClass,
            required: true,
          };
          return (
            <div key={field.name}>
              <label htmlFor={props.id} className={labelClass}>{field.label}</label>
              {field.multiline ? <textarea {...props} rows={5} /> : <input {...props} />}
              {field.multiline && <p className={hintClass}>Leave a blank line to start a new paragraph.</p>}
            </div>
          );
        })}

        <div>
          <p className={labelClass}>Insert a placeholder into the {FIELDS.find((f) => f.name === focused)?.label.toLowerCase()}</p>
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
          <p className={hintClass}>The order items, totals and address are added automatically.</p>
        </div>

        <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-200 dark:border-stone-800">
          <button type="submit" disabled={!dirty || !!busy} className={primaryButton}>
            <Save className="w-4 h-4" /> {busy === "save" ? "Saving..." : "Save"}
          </button>
          {dirty && (
            <button type="button" onClick={() => setForm(pick(template))} className={secondaryButton}>
              Undo changes
            </button>
          )}
          <button type="button" onClick={reset} disabled={!!busy || (isDefault && !template.customized)} className={secondaryButton}>
            <RotateCcw className="w-4 h-4" /> Reset to default
          </button>
        </div>

        <div className="pt-4 border-t border-stone-200 dark:border-stone-800">
          <label htmlFor="tpl-test-to" className={labelClass}>Send a test email</label>
          <div className="flex gap-2">
            <input id="tpl-test-to" type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@example.com" className={inputClass} />
            <button type="button" onClick={test} disabled={!!busy || !testTo} className={secondaryButton}>
              <Send className="w-4 h-4" /> {busy === "test" ? "Sending..." : "Send"}
            </button>
          </div>
          <p className={hintClass}>Uses made-up order details, and the saved wording.</p>
        </div>
      </form>

      <section className={`${panelClass} overflow-hidden flex flex-col min-h-[640px]`} aria-label="Preview">
        <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 text-sm">
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">Preview</span>
          <p className="truncate text-stone-900 dark:text-stone-100 font-semibold" title={preview?.subject}>
            {preview?.subject ?? "…"}
          </p>
        </div>
        {previewError ? (
          <div role="alert" className="m-4 px-4 py-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-200">{previewError}</div>
        ) : (
          // sandbox="" : the preview can't run scripts or reach this page.
          <iframe title={`${template.name} preview`} sandbox="" srcDoc={preview?.html ?? ""} className="flex-1 w-full bg-[#eef2f6]" />
        )}
      </section>
    </div>
  );
};
