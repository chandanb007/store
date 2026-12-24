import { useEffect, useState } from "react";
import { BellRing, RefreshCw } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as notificationService from "../../../services/admin/notificationService.js";
import { TemplateEditor } from "./TemplateEditor.jsx";
import { ProviderSettings } from "./ProviderSettings.jsx";
import { ChannelSwitches } from "./ChannelSwitches.jsx";
import { SmsTemplateEditor } from "./SmsTemplateEditor.jsx";
import { SmsProviderSettings } from "./SmsProviderSettings.jsx";
import { panelClass } from "./styles.js";

const TABS = [
  { key: "templates", label: "Email templates" },
  { key: "provider", label: "Email provider" },
  { key: "smsTemplates", label: "SMS templates" },
  { key: "smsProvider", label: "SMS provider" },
  { key: "activity", label: "Recent activity" },
];
const STATUS = {
  sent: { label: "Sent", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
  saved: { label: "In outbox", className: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" },
  retrying: { label: "Retrying", className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300" },
  failed: { label: "Failed", className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" },
  skipped: { label: "Not sent", className: "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300" },
};
const timeFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const TemplateList = ({ label, templates, selected, onSelect }) => (
  <nav aria-label={label} className={`${panelClass} p-2`}>
    <ul className="space-y-0.5">
      {templates.map((t) => (
        <li key={t.key}>
          <button
            type="button"
            onClick={() => onSelect(t.key)}
            aria-current={selected === t.key ? "true" : undefined}
            className={`w-full text-left px-3 py-2 rounded-lg text-sm cursor-pointer ${
              selected === t.key
                ? "bg-gold-500/15 text-stone-900 dark:text-white font-semibold"
                : "text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
            }`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="truncate">{t.name}</span>
              <span className={`shrink-0 text-xs font-semibold ${t.enabled ? "text-emerald-700 dark:text-emerald-400" : "text-stone-500 dark:text-stone-400"}`}>
                {t.enabled ? "On" : "Off"}
              </span>
            </span>
            {t.customized && <span className="block text-xs text-stone-500 dark:text-stone-400 font-normal">Edited wording</span>}
          </button>
        </li>
      ))}
    </ul>
  </nav>
);

export const Notifications = () => {
  const { currentUser } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("templates");
  const [selected, setSelected] = useState("welcome");
  const [selectedSms, setSelectedSms] = useState("welcome");

  const load = async () => {
    setLoading(true);
    try {
      const response = await notificationService.getOverview();
      setData(response.data.data);
      setError("");
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load the notification settings.");
    }
    setLoading(false);
  };
  useEffect(() => {
    load();
  }, []);

  const replaceTemplate = (saved) =>
    setData((d) => ({ ...d, templates: d.templates.map((t) => (t.key === selected ? { ...t, ...saved } : t)) }));

  const replaceSmsTemplate = (saved) =>
    setData((d) => ({ ...d, sms: { ...d.sms, templates: d.sms.templates.map((t) => (t.key === selectedSms ? { ...t, ...saved } : t)) } }));

  const templates = data?.templates ?? [];
  const smsTemplate = data?.sms.templates.find((t) => t.key === selectedSms);
  const template = templates.find((t) => t.key === selected);
  const provider = data?.provider;
  const labelFor = ({ kind, channel }) => {
    if (kind === "staffInvite") return "Staff invitation";
    const key = kind.replace(/^test:/, "");
    const name = (channel === "sms" ? data.sms.templates : templates).find((t) => t.key === key)?.name ?? key;
    return kind.startsWith("test:") ? `Test: ${name}` : name;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <BellRing className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Notifications
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            The emails and SMS customers get from your store.
          </p>
        </div>
        <button type="button" onClick={load} title="Refresh" aria-label="Refresh" className="p-2 rounded-full border border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:text-gold-700 cursor-pointer">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {data && (
        <ChannelSwitches
          channels={data.channels}
          provider={provider}
          smsProvider={data.sms.provider}
          onSaved={(channels) => setData((d) => ({ ...d, channels }))}
        />
      )}

      <div role="tablist" aria-label="Notification settings" className="flex gap-1 border-b border-stone-200 dark:border-stone-800 overflow-x-auto overflow-y-hidden">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 -mb-px border-b-2 text-sm font-semibold whitespace-nowrap cursor-pointer ${
              tab === t.key
                ? "border-gold-500 text-stone-900 dark:text-white"
                : "border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200"
            }`}
          >
            {t.label}
            {t.key === "activity" && data?.activity?.some((a) => a.status === "failed") && (
              <span className="ml-1.5 inline-block w-2 h-2 rounded-full bg-red-500" aria-label="has failures" />
            )}
          </button>
        ))}
      </div>

      {error && <div role="alert" className="px-4 py-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}
      {!data && !error && <p className="py-10 text-center text-sm text-stone-500 dark:text-stone-400">Loading...</p>}

      {data && tab === "templates" && (
        <div className="grid lg:grid-cols-[240px_minmax(0,1fr)] gap-4 items-start">
          <TemplateList label="Emails" templates={templates} selected={selected} onSelect={setSelected} />
          {template && <TemplateEditor key={template.key} template={template} adminEmail={currentUser?.email} onSaved={replaceTemplate} />}
        </div>
      )}

      {data && tab === "smsTemplates" && (
        <div className="grid lg:grid-cols-[240px_minmax(0,1fr)] gap-4 items-start">
          <TemplateList label="SMS" templates={data.sms.templates} selected={selectedSms} onSelect={setSelectedSms} />
          {smsTemplate && (
            <SmsTemplateEditor
              key={smsTemplate.key}
              template={smsTemplate}
              sample={data.sms.sample}
              providerName={data.sms.provider.name}
              channelOn={data.channels.sms}
              onSaved={replaceSmsTemplate}
            />
          )}
        </div>
      )}

      {data && tab === "smsProvider" && (
        <SmsProviderSettings provider={data.sms.provider} onSaved={(saved) => setData((d) => ({ ...d, sms: { ...d.sms, provider: saved } }))} />
      )}

      {data && tab === "provider" && (
        <ProviderSettings provider={provider} onSaved={(saved) => setData((d) => ({ ...d, provider: saved }))} />
      )}

      {data && tab === "activity" && (
        <div className={`${panelClass} overflow-x-auto`}>
          <p className="px-4 pt-4 text-xs text-stone-500 dark:text-stone-400">
            The last 100 emails and SMS since the server started. If a provider can't be reached, the message is tried twice more (after 30 seconds and 5 minutes). Nothing is listed for a channel that is switched off.
          </p>
          <table className="w-full text-sm mt-2">
            <thead>
              <tr className="text-left text-xs font-semibold text-stone-500 dark:text-stone-400">
                <th className="px-4 py-2 font-semibold">When</th>
                <th className="px-4 py-2 font-semibold">Type</th>
                <th className="px-4 py-2 font-semibold">Message</th>
                <th className="px-4 py-2 font-semibold">To</th>
                <th className="px-4 py-2 font-semibold">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
              {data.activity.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-stone-500 dark:text-stone-400">Nothing since the server started.</td></tr>
              )}
              {data.activity.map((a, i) => (
                <tr key={`${a.at}-${i}`} className="align-top">
                  <td className="px-4 py-2 whitespace-nowrap">{timeFormat.format(new Date(a.at))}</td>
                  <td className="px-4 py-2">{a.channel === "sms" ? "SMS" : "Email"}</td>
                  <td className="px-4 py-2">{labelFor(a)}</td>
                  <td className="px-4 py-2 break-all">{a.to}</td>
                  <td className="px-4 py-2">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS[a.status]?.className ?? ""}`}>{STATUS[a.status]?.label ?? a.status}</span>
                    {a.detail && <span className="block mt-1 text-xs text-stone-500 dark:text-stone-400 break-words">{a.detail}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
