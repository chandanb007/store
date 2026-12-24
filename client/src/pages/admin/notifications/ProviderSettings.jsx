import { useEffect, useState } from "react";
import { Inbox, PlugZap, Save, Server } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as notificationService from "../../../services/admin/notificationService.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton, secondaryButton } from "./styles.js";

// Common providers' SMTP servers, to fill the form in one click.
const PRESETS = [
  { name: "Gmail / Google Workspace", host: "smtp.gmail.com", port: 587, secure: false, note: "Use an app password (Google Account → Security → App passwords), not your normal password." },
  { name: "Outlook / Microsoft 365", host: "smtp.office365.com", port: 587, secure: false, note: "SMTP sending (SMTP AUTH) must be switched on for the mailbox." },
  { name: "Zoho Mail", host: "smtp.zoho.in", port: 465, secure: true, note: "Use smtp.zoho.com if your account isn't in the India data centre." },
  { name: "SendGrid", host: "smtp.sendgrid.net", port: 587, secure: false, user: "apikey", note: "The username is the word apikey; the password is your SendGrid API key." },
  { name: "Brevo", host: "smtp-relay.brevo.com", port: 587, secure: false, note: "Use the SMTP login and key from Brevo → SMTP & API." },
  { name: "Amazon SES (Mumbai)", host: "email-smtp.ap-south-1.amazonaws.com", port: 587, secure: false, note: "Use SES SMTP credentials, and verify your sender address first." },
];
const SECURITY = [
  { value: "auto", label: "Automatic (from the port)" },
  { value: "tls", label: "SSL/TLS from the start (usually port 465)" },
  { value: "starttls", label: "STARTTLS (usually port 587)" },
];
const toForm = (p) => ({
  mode: p.mode,
  host: p.host || "",
  port: String(p.port || 587),
  security: p.secure === true ? "tls" : p.secure === false ? "starttls" : "auto",
  user: p.user || "",
  pass: "",
  removePass: false,
  fromName: p.fromName || "",
  fromEmail: p.fromEmail || "",
  replyTo: p.replyTo || "",
  redirectTo: p.redirectTo || "",
});
const toPayload = (f) => ({
  mode: f.mode,
  host: f.host.trim(),
  port: Number(f.port) || 587,
  secure: f.security === "tls" ? true : f.security === "starttls" ? false : null,
  user: f.user.trim(),
  // Empty box: keep the saved password. Ticked "remove": delete it.
  pass: f.removePass ? "" : f.pass || null,
  fromName: f.fromName.trim(),
  fromEmail: f.fromEmail.trim(),
  replyTo: f.replyTo.trim(),
  redirectTo: f.redirectTo.trim(),
});

export const ProviderSettings = ({ provider, onSaved }) => {
  const { addNotification } = useApp();
  const [form, setForm] = useState(() => toForm(provider));
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null); // { ok, text }
  const [note, setNote] = useState("");

  useEffect(() => setForm(toForm(provider)), [provider]);

  const change = (changes) => {
    setForm((f) => ({ ...f, ...changes }));
    setResult(null);
  };
  const input = (name, extra = {}) => ({
    id: `mail-${name}`,
    value: form[name],
    onChange: (e) => change({ [name]: e.target.value }),
    className: inputClass,
    ...extra,
  });
  const smtp = form.mode === "smtp";
  const dirty = JSON.stringify(toPayload(form)) !== JSON.stringify(toPayload(toForm(provider)));

  const usePreset = (name) => {
    const preset = PRESETS.find((p) => p.name === name);
    if (!preset) return;
    change({
      host: preset.host,
      port: String(preset.port),
      security: preset.secure ? "tls" : "starttls",
      ...(preset.user ? { user: preset.user } : {}),
    });
    setNote(preset.note);
  };

  const save = async (e) => {
    e.preventDefault();
    setBusy("save");
    try {
      const response = await notificationService.saveProvider(toPayload(form));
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
      const response = await notificationService.testConnection(toPayload(form));
      setResult({ ok: true, text: response.data.data.detail });
    } catch (err) {
      setResult({ ok: false, text: err.response?.data?.message || "The connection test failed." });
    }
    setBusy("");
  };

  const modeCard = (value, Icon, title, text) => (
    <label
      className={`flex gap-3 p-4 rounded-xl border cursor-pointer ${
        form.mode === value
          ? "border-gold-500 bg-gold-50/60 dark:bg-gold-900/20 ring-2 ring-gold-500/20"
          : "border-stone-200 dark:border-stone-700 hover:border-stone-300"
      }`}
    >
      <input type="radio" name="mode" value={value} checked={form.mode === value} onChange={() => change({ mode: value })} className="mt-1 accent-gold-500" />
      <span>
        <span className="flex items-center gap-1.5 font-semibold text-sm text-stone-900 dark:text-stone-100">
          <Icon className="w-4 h-4 text-gold-700 dark:text-gold-400" /> {title}
        </span>
        <span className="block text-xs text-stone-500 dark:text-stone-400 mt-0.5">{text}</span>
      </span>
    </label>
  );

  return (
    <form onSubmit={save} className={`${panelClass} p-5 space-y-6 max-w-3xl`}>
      {provider.fromEnv && (
        <p className="px-4 py-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 text-sm border border-sky-200 dark:border-sky-900">
          These settings come from the server's .env file. Saving here replaces them.
        </p>
      )}
      {provider.passUnreadable && (
        <p role="alert" className="px-4 py-3 rounded-xl bg-amber-50 text-amber-900 text-sm border border-amber-200">
          The saved password can't be read any more (the server's secret changed). Enter it again and save.
        </p>
      )}

      <fieldset>
        <legend className={labelClass}>How emails are delivered</legend>
        <div className="grid sm:grid-cols-2 gap-3">
          {modeCard("outbox", Inbox, "Save to outbox (testing)", "Nothing is sent. Each email is saved in server/data/outbox to check.")}
          {modeCard("smtp", Server, "Send with an SMTP server", "Gmail, Outlook, Zoho, SendGrid, Amazon SES or your host's mail server.")}
        </div>
      </fieldset>

      {smtp && (
        <fieldset className="space-y-4 pt-5 border-t border-stone-200 dark:border-stone-800">
          <legend className="sr-only">SMTP server</legend>
          <div>
            <label htmlFor="mail-preset" className={labelClass}>Fill in for a common provider</label>
            <select id="mail-preset" defaultValue="" onChange={(e) => usePreset(e.target.value)} className={inputClass}>
              <option value="" disabled>Choose a provider...</option>
              {PRESETS.map((p) => <option key={p.name}>{p.name}</option>)}
            </select>
            {note && <p className={hintClass}>{note}</p>}
          </div>
          <div className="grid sm:grid-cols-[1fr_120px] gap-4">
            <div>
              <label htmlFor="mail-host" className={labelClass}>SMTP server</label>
              <input {...input("host", { placeholder: "smtp.example.com", autoComplete: "off", required: true })} />
            </div>
            <div>
              <label htmlFor="mail-port" className={labelClass}>Port</label>
              <input {...input("port", { inputMode: "numeric", pattern: "[0-9]*", required: true })} />
            </div>
          </div>
          <div>
            <label htmlFor="mail-security" className={labelClass}>Encryption</label>
            <select {...input("security")}>
              {SECURITY.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="mail-user" className={labelClass}>Username</label>
              <input {...input("user", { autoComplete: "off", placeholder: "Often your email address" })} />
            </div>
            <div>
              <label htmlFor="mail-pass" className={labelClass}>Password or API key</label>
              <input
                {...input("pass", {
                  type: "password",
                  autoComplete: "new-password",
                  disabled: form.removePass,
                  placeholder: provider.hasPassword ? "Saved. Leave empty to keep it" : "Not set",
                })}
              />
              {provider.hasPassword && (
                <label className="mt-1 flex items-center gap-1.5 text-xs text-stone-600 dark:text-stone-400 cursor-pointer">
                  <input type="checkbox" checked={form.removePass} onChange={(e) => change({ removePass: e.target.checked, pass: "" })} className="accent-gold-500" />
                  Remove the saved password
                </label>
              )}
            </div>
          </div>
          <p className={hintClass}>The password is stored encrypted on the server and is never shown again.</p>
        </fieldset>
      )}

      <fieldset className="space-y-4 pt-5 border-t border-stone-200 dark:border-stone-800">
        <legend className="sr-only">Sender</legend>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="mail-fromName" className={labelClass}>Sender name</label>
            <input {...input("fromName", { maxLength: 100, placeholder: "Your store" })} />
          </div>
          <div>
            <label htmlFor="mail-fromEmail" className={labelClass}>Sender address</label>
            <input {...input("fromEmail", { type: "email", required: smtp, placeholder: "orders@yourstore.com" })} />
            {smtp && <p className={hintClass}>Usually must match the mail account above.</p>}
          </div>
          <div>
            <label htmlFor="mail-replyTo" className={labelClass}>Replies go to (optional)</label>
            <input {...input("replyTo", { type: "email", placeholder: "help@yourstore.com" })} />
          </div>
          <div>
            <label htmlFor="mail-redirectTo" className={labelClass}>Test inbox (optional)</label>
            <input {...input("redirectTo", { type: "email", placeholder: "you@yourstore.com" })} />
            <p className={hintClass}>While set, every customer email goes here instead. Clear it to go live.</p>
          </div>
        </div>
      </fieldset>

      {result && (
        <p role="status" className={`px-4 py-3 rounded-xl text-sm border ${result.ok ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"}`}>
          {result.text}
        </p>
      )}

      <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-200 dark:border-stone-800">
        <button type="submit" disabled={!dirty || !!busy} className={primaryButton}>
          <Save className="w-4 h-4" /> {busy === "save" ? "Saving..." : "Save settings"}
        </button>
        {smtp && (
          <button type="button" onClick={test} disabled={!!busy || !form.host} className={secondaryButton}>
            <PlugZap className="w-4 h-4" /> {busy === "test" ? "Connecting..." : "Test connection"}
          </button>
        )}
        {dirty && (
          <button type="button" onClick={() => change(toForm(provider))} className={secondaryButton}>
            Undo changes
          </button>
        )}
      </div>
    </form>
  );
};
