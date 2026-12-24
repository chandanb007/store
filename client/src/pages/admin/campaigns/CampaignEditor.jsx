import { useEffect, useRef, useState } from "react";
import { AdminLink } from "../../../components/AdminLink.jsx";
import { ArrowLeft, Mail, MessageSquareText, Save, Send, Trash2, Users } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as campaignService from "../../../services/admin/campaignService.js";
import { measureSms } from "../notifications/smsLength.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";
import { CHANNEL, PROVIDER, SEGMENTS, customers, errorText } from "./shared.jsx";

const EMPTY = {
  name: "", channel: "EMAIL", audience: { type: "all" },
  subject: "", heading: "", message: "", button: "", buttonUrl: "", templateId: "",
};
const toForm = (c) => Object.fromEntries(Object.keys(EMPTY).map((k) => [k, c?.[k] ?? EMPTY[k]]));
const readable = (count, perMinute) => {
  const minutes = Math.ceil(count / perMinute);
  return minutes <= 1 ? "about a minute" : minutes < 90 ? `about ${minutes} minutes` : `about ${Math.round(minutes / 60)} hours`;
};

/** Writes a new campaign or edits a draft, then sends it after a confirmation. */
export const CampaignEditor = ({ campaign, channels, onBack, onSaved }) => {
  const { addNotification, currentUser } = useApp();
  const [form, setForm] = useState(() => toForm(campaign));
  const [saved, setSaved] = useState(() => (campaign?.id ? toForm(campaign) : null));
  const [id, setId] = useState(campaign?.id ?? null);
  const [audience, setAudience] = useState(null); // { recipients, ... } or { error }
  const [preview, setPreview] = useState({});
  const [testTo, setTestTo] = useState({ EMAIL: currentUser?.email || "", SMS: "" });
  const [confirming, setConfirming] = useState(null); // recipients to confirm
  const [busy, setBusy] = useState("");
  const [focused, setFocused] = useState("message");
  const refs = useRef({});

  const email = form.channel === "EMAIL";
  const channel = channels[form.channel];
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const segment = SEGMENTS.find((s) => s.type === form.audience.type);
  const audienceKey = JSON.stringify([form.channel, form.audience]);
  const { name, audience: rule, ...content } = form;
  const contentKey = JSON.stringify(content);
  const complete = form.message.trim() && (!email || (form.subject.trim() && form.heading.trim()));

  const change = (changes) => setForm((f) => ({ ...f, ...changes }));

  useEffect(() => {
    let current = true;
    setAudience(null);
    const timer = setTimeout(async () => {
      try {
        const response = await campaignService.countAudience(...JSON.parse(audienceKey));
        if (current) setAudience(response.data.data);
      } catch (err) {
        if (current) setAudience({ error: errorText(err, "The customers couldn't be counted.") });
      }
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [audienceKey]);

  // Preview a moment after typing stops.
  useEffect(() => {
    if (!complete) {
      setPreview({});
      return undefined;
    }
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const response = await campaignService.previewCampaign(JSON.parse(contentKey));
        if (current) setPreview(response.data.data);
      } catch (err) {
        if (current) setPreview({ error: errorText(err, "The preview couldn't be made.") });
      }
    }, 700);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [contentKey, complete]);

  const run = async (kind, action) => {
    setBusy(kind);
    try {
      return await action();
    } catch (err) {
      addNotification("error", errorText(err));
      return null;
    } finally {
      setBusy("");
    }
  };
  // Returns the saved campaign, or null when saving failed.
  const save = (quiet = false) =>
    run("save", async () => {
      const response = await campaignService.saveCampaign(id, form);
      const draft = response.data.data;
      setId(draft.id);
      setSaved(form);
      if (!quiet) addNotification("success", response.data.message);
      return draft;
    });
  const askToSend = async () => {
    const draft = id && !dirty ? { id } : await save(true);
    if (!draft) return;
    await run("send", async () => {
      const response = await campaignService.countAudience(form.channel, form.audience);
      setAudience(response.data.data);
      setConfirming(response.data.data.recipients);
    });
  };
  const send = () =>
    run("send", async () => {
      try {
        const response = await campaignService.sendCampaign(id, confirming);
        addNotification("success", response.data.message);
        onSaved(response.data.data);
      } finally {
        setConfirming(null);
      }
    });
  const test = () =>
    run("test", async () => {
      const response = await campaignService.testCampaign({ ...content, to: testTo[form.channel] });
      addNotification("success", response.data.message);
    });
  const remove = () =>
    run("delete", async () => {
      if (!window.confirm("Delete this draft? This can't be undone.")) return;
      const response = await campaignService.deleteCampaign(id);
      addNotification("success", response.data.message);
      onBack();
    });
  const leave = () => {
    if (dirty && (form.message || form.subject || form.name) && !window.confirm("Leave without saving your changes?")) return;
    onBack();
  };

  const insert = (placeholder) => {
    const field = email ? focused : "message";
    const el = refs.current[field];
    const token = `{{${placeholder}}}`;
    const start = el?.selectionStart ?? form[field].length;
    const end = el?.selectionEnd ?? start;
    change({ [field]: form[field].slice(0, start) + token + form[field].slice(end) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };
  const field = (key, max, extra = {}) => ({
    id: `campaign-${key}`, value: form[key], maxLength: max, className: inputClass,
    onChange: (e) => change({ [key]: e.target.value }), ...extra,
  });
  const textField = (key, max, extra = {}) => field(key, max, { ref: (el) => (refs.current[key] = el), onFocus: () => setFocused(key), ...extra });
  const size = preview.text ? measureSms(preview.text) : null;

  return (
    <div className="space-y-4">
      <button type="button" onClick={leave} className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 dark:text-stone-300 hover:text-gold-700 cursor-pointer">
        <ArrowLeft className="w-4 h-4" /> All bulk messages
      </button>

      <div className="grid xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-4 items-start">
        <form className={`${panelClass} p-5 space-y-5`} onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div>
            <label htmlFor="campaign-name" className={labelClass}>Name (only admins see it)</label>
            <input {...field("name", 100, { required: true, placeholder: "e.g. Diwali sale" })} />
          </div>

          <fieldset>
            <legend className={labelClass}>Send as</legend>
            <div className="grid grid-cols-2 gap-3">
              {[["EMAIL", Mail], ["SMS", MessageSquareText]].map(([key, Icon]) => (
                <label key={key} className={`flex items-center gap-2 p-3 rounded-xl border text-sm font-semibold cursor-pointer text-stone-900 dark:text-stone-100 ${form.channel === key ? "border-gold-500 bg-gold-50/60 dark:bg-gold-900/20 ring-2 ring-gold-500/20" : "border-stone-200 dark:border-stone-700"}`}>
                  <input type="radio" name="channel" checked={form.channel === key} onChange={() => change({ channel: key })} className="accent-gold-500" />
                  <Icon className="w-4 h-4 text-gold-700 dark:text-gold-400" /> {CHANNEL[key]}
                </label>
              ))}
            </div>
            {channel.blocked ? (
              <p className="mt-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-900 text-xs">
                Can't be sent right now: {channel.blocked} You can still write and save it. <AdminLink to="/admin/notifications" className="underline font-semibold">Notification settings</AdminLink>
              </p>
            ) : (
              <p className={hintClass}>Goes through {PROVIDER[channel.provider] ?? channel.provider}.</p>
            )}
          </fieldset>

          <div>
            <label htmlFor="campaign-audience" className={labelClass}>Who gets it</label>
            <div className="flex gap-2">
              <select
                id="campaign-audience"
                value={form.audience.type}
                onChange={(e) => {
                  const next = SEGMENTS.find((s) => s.type === e.target.value);
                  change({ audience: next.days ? { type: next.type, days: next.days } : { type: next.type } });
                }}
                className={inputClass}
              >
                {SEGMENTS.map((s) => <option key={s.type} value={s.type}>{s.label}</option>)}
              </select>
              {segment.days && (
                <input
                  type="number" min={1} max={3650} required aria-label="Number of days"
                  value={form.audience.days ?? ""}
                  onChange={(e) => change({ audience: { type: segment.type, days: e.target.value === "" ? "" : Number(e.target.value) } })}
                  className={`${inputClass} !w-24`}
                />
              )}
            </div>
            <div className="mt-2 text-xs text-stone-600 dark:text-stone-300 flex gap-1.5" aria-live="polite">
              <Users className="w-4 h-4 shrink-0 text-gold-700 dark:text-gold-400" />
              {!audience ? "Counting..." : audience.error ? <span className="text-red-700 dark:text-red-400">{audience.error}</span> : (
                <span>
                  <strong>{customers(audience.recipients)}</strong> will get it.
                  {audience.optedOut > 0 && ` ${audience.optedOut} unsubscribed.`}
                  {audience.noAddress > 0 && ` ${audience.noAddress} without a usable ${email ? "email" : "mobile number"}.`}
                  {audience.demo > 0 && ` ${audience.demo} are demo customers: theirs is only saved to the outbox.`}
                </span>
              )}
            </div>
          </div>

          {email && (
            <>
              <div>
                <label htmlFor="campaign-subject" className={labelClass}>Subject line</label>
                <input {...textField("subject", 200, { required: true })} />
              </div>
              <div>
                <label htmlFor="campaign-heading" className={labelClass}>Heading</label>
                <input {...textField("heading", 200, { required: true })} />
              </div>
            </>
          )}
          <div>
            <label htmlFor="campaign-message" className={labelClass}>Message</label>
            <textarea {...textField("message", email ? 5000 : 480, { required: true, rows: email ? 8 : 5 })} />
            {email && <p className={hintClass}>Leave a blank line to start a new paragraph. An unsubscribe link is added at the bottom.</p>}
            {!email && channel.provider === "fast2sms" && <p className={hintClass}>This must match your DLT-approved promotional template exactly.</p>}
            {!email && channel.provider === "msg91" && <p className={hintClass}>MSG91 sends the wording saved in your MSG91 account. Keep this copy the same.</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {channel.placeholders.map((p) => (
                <button key={p} type="button" onClick={() => insert(p)} className="px-2 py-1 rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 font-mono text-xs text-stone-700 dark:text-stone-200 hover:border-gold-500 cursor-pointer">
                  {`{{${p}}}`}
                </button>
              ))}
            </div>
          </div>
          {email ? (
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="campaign-button" className={labelClass}>Button text (optional)</label>
                <input {...textField("button", 40, { placeholder: "e.g. Shop the sale" })} />
              </div>
              <div>
                <label htmlFor="campaign-buttonUrl" className={labelClass}>Button link</label>
                <input {...field("buttonUrl", 500, { type: "url", placeholder: "Your store's home page", disabled: !form.button })} />
              </div>
            </div>
          ) : channel.provider !== "twilio" && (
            <div>
              <label htmlFor="campaign-templateId" className={labelClass}>Template ID {channel.provider === "msg91" ? "(required)" : "(optional)"}</label>
              <input {...field("templateId", 60, { autoComplete: "off" })} />
              <p className={hintClass}>The ID of this message's approved promotional template.</p>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-4 border-t border-stone-200 dark:border-stone-800">
            <button type="button" onClick={askToSend} disabled={!!busy || !complete || !form.name.trim() || !!channel.blocked || !audience?.recipients} className={primaryButton}>
              <Send className="w-4 h-4" /> {busy === "send" ? "Please wait..." : "Send..."}
            </button>
            <button type="submit" disabled={!!busy || !dirty} className={secondaryButton}><Save className="w-4 h-4" /> {busy === "save" ? "Saving..." : "Save draft"}</button>
            {id && <button type="button" onClick={remove} disabled={!!busy} className={secondaryButton}><Trash2 className="w-4 h-4" /> Delete draft</button>}
          </div>
        </form>

        <div className="space-y-4">
          <section className={`${panelClass} overflow-hidden`} aria-label="Preview">
            <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 text-sm">
              <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">Preview</span>
              {email && <p className="truncate font-semibold text-stone-900 dark:text-stone-100">{preview.subject ?? ""}</p>}
            </div>
            {preview.error ? (
              <p role="alert" className="m-4 px-4 py-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-200">{preview.error}</p>
            ) : !complete ? (
              <p className="px-4 py-12 text-center text-sm text-stone-500 dark:text-stone-400">{email ? "Fill in the subject, heading and message to see the email." : "Write the message to see the SMS."}</p>
            ) : email ? (
              // sandbox="": the preview can't run scripts or reach this page.
              <iframe title="Email preview" sandbox="" srcDoc={preview.html ?? ""} className="block w-full h-[520px] bg-[#eef2f6]" />
            ) : (
              <div className="p-5">
                <p className="max-w-xs px-4 py-3 rounded-2xl rounded-bl-sm bg-stone-100 dark:bg-stone-800 text-sm leading-relaxed text-stone-900 dark:text-stone-100 whitespace-pre-wrap break-words">{preview.text}</p>
                {size && (
                  <p className="mt-3 text-xs text-stone-600 dark:text-stone-300">
                    {size.length} characters: charged as <strong>{size.parts} SMS</strong> per customer.
                    {!size.plain && " Special characters (such as ₹, emoji or Hindi) make it longer."}
                  </p>
                )}
              </div>
            )}
          </section>

          <section className={`${panelClass} p-5`}>
            <label htmlFor="campaign-test" className={labelClass}>Send yourself a test first</label>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); test(); }}>
              <input id="campaign-test" type={email ? "email" : "tel"} required value={testTo[form.channel]} onChange={(e) => setTestTo((t) => ({ ...t, [form.channel]: e.target.value }))} placeholder={email ? "you@example.com" : "Your mobile number"} className={inputClass} />
              <button type="submit" disabled={!!busy || !complete} className={secondaryButton}>{busy === "test" ? "Sending..." : "Test"}</button>
            </form>
          </section>
        </div>
      </div>

      {confirming !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onKeyDown={(e) => e.key === "Escape" && !busy && setConfirming(null)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-md rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 p-6 space-y-4 shadow-2xl">
            <h2 id="confirm-title" className="font-serif text-lg font-bold text-stone-900 dark:text-white">
              Send this {email ? "email" : "SMS"} to {customers(confirming)}?
            </h2>
            <ul className="text-sm text-stone-700 dark:text-stone-300 space-y-1.5 list-disc pl-5">
              <li>It goes through {PROVIDER[channel.provider] ?? channel.provider}.</li>
              {!email && size && channel.provider !== "outbox" && <li>Your provider charges for about {(size.parts * (confirming - (audience?.demo ?? 0))).toLocaleString("en-IN")} SMS.</li>}
              {channel.provider !== "outbox" && <li>It takes {readable(confirming - (audience?.demo ?? 0), channel.perMinute)}. You can pause it at any time.</li>}
              <li>Messages that have gone out can't be taken back.</li>
            </ul>
            <div className="flex justify-end gap-2">
              <button type="button" autoFocus onClick={() => setConfirming(null)} disabled={!!busy} className={secondaryButton}>Not yet</button>
              <button type="button" onClick={send} disabled={!!busy || !confirming} className={primaryButton}>{busy === "send" ? "Starting..." : `Send to ${confirming.toLocaleString("en-IN")}`}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
