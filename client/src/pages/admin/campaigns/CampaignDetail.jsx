import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Copy, Pause, Play, RotateCcw, Square } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as campaignService from "../../../services/admin/campaignService.js";
import { panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";
import { Badge, CHANNEL, Pages, RECIPIENT, audienceText, errorText, handled, when } from "./shared.jsx";

/** Progress and results of a campaign that has been sent. */
export const CampaignDetail = ({ campaign, onChange, onBack, onCopy }) => {
  const { addNotification } = useApp();
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [people, setPeople] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = useRef(onChange);
  change.current = onChange;

  const { id, status, counts, total } = campaign;
  const done = handled(campaign);
  const percent = total ? Math.round((done / total) * 100) : 0;
  const progressKey = `${status}:${done}`;

  // Follow it while it's being sent.
  useEffect(() => {
    if (status !== "SENDING") return undefined;
    const timer = setInterval(async () => {
      try {
        const response = await campaignService.getCampaign(id);
        change.current(response.data.data);
      } catch { /* the next try may work */ }
    }, 2500);
    return () => clearInterval(timer);
  }, [id, status]);

  useEffect(() => {
    let current = true;
    campaignService.getRecipients(id, { page, status: filter || undefined })
      .then((response) => current && setPeople(response.data.data))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [id, page, filter, progressKey]);

  const act = async (action, question) => {
    if (question && !window.confirm(question)) return;
    setBusy(true);
    try {
      const response = await campaignService.changeCampaign(id, action);
      addNotification("success", response.data.message);
      onChange(response.data.data);
    } catch (err) {
      addNotification("error", errorText(err));
    }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 dark:text-stone-300 hover:text-gold-600 cursor-pointer">
        <ArrowLeft className="w-4 h-4" /> All bulk messages
      </button>

      <section className={`${panelClass} p-5 space-y-4`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-white flex flex-wrap items-center gap-2">{campaign.name} <Badge status={status} /></h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {CHANNEL[campaign.channel]} · {audienceText(campaign.audience)} · Started {when(campaign.startedAt)}{campaign.createdBy ? ` · Written by ${campaign.createdBy}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {status === "SENDING" && <button type="button" disabled={busy} onClick={() => act("pause")} className={secondaryButton}><Pause className="w-4 h-4" /> Pause</button>}
            {status === "PAUSED" && <button type="button" disabled={busy} onClick={() => act("resume")} className={primaryButton}><Play className="w-4 h-4" /> Continue</button>}
            {["SENDING", "PAUSED"].includes(status) && (
              <button type="button" disabled={busy} onClick={() => act("cancel", "Stop this for good? Customers who haven't got it yet won't get it.")} className={secondaryButton}><Square className="w-4 h-4" /> Stop</button>
            )}
            {["PAUSED", "COMPLETED"].includes(status) && counts.FAILED > 0 && (
              <button type="button" disabled={busy} onClick={() => act("retry-failed")} className={secondaryButton}><RotateCcw className="w-4 h-4" /> Try failed again</button>
            )}
            <button type="button" onClick={onCopy} className={secondaryButton}><Copy className="w-4 h-4" /> Copy</button>
          </div>
        </div>

        {status === "PAUSED" && (
          <p role="status" className="px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-900 text-sm">
            <strong className="block">Paused. Press Continue to carry on with the rest.</strong>
            {campaign.pauseReason}
          </p>
        )}
        <div>
          <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Progress" className="h-2.5 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
            <div className="h-full bg-gold-500 transition-all" style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-300">{done} of {total} done ({percent}%)</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[["", "All", total], ...Object.keys(RECIPIENT).filter((s) => counts[s] > 0).map((s) => [s, RECIPIENT[s][0], counts[s]])].map(([key, label, n]) => (
            <button
              key={key || "all"} type="button" aria-pressed={filter === key}
              onClick={() => { setFilter(key); setPage(1); }}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer text-stone-700 dark:text-stone-200 ${filter === key ? "border-gold-500 bg-gold-500/15" : "border-stone-200 dark:border-stone-700"}`}
            >
              {label}: {n}
            </button>
          ))}
        </div>
        {counts.UNSURE > 0 && <p className="text-xs text-stone-500 dark:text-stone-400">"Not confirmed" means the provider didn't say whether it was sent. These aren't tried again, so nobody gets it twice.</p>}
      </section>

      <section className={`${panelClass} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-stone-500 dark:text-stone-400">
              {["Customer", "To", "Result"].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
            {people?.recipients.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-4 py-2">{[r.user.firstName, r.user.lastName].filter(Boolean).join(" ")}</td>
                <td className="px-4 py-2 break-all">{r.to}</td>
                <td className="px-4 py-2">
                  <Badge status={r.status} recipient />
                  {r.detail && <span className="block mt-1 text-xs text-stone-500 dark:text-stone-400 break-words">{r.detail}</span>}
                </td>
              </tr>
            ))}
            {people?.recipients.length === 0 && <tr><td colSpan={3} className="px-4 py-8 text-center text-stone-500">Nobody here.</td></tr>}
          </tbody>
        </table>
        {people && <Pages page={people.page} totalPages={people.totalPages} onChange={setPage} />}
      </section>

      <section className={`${panelClass} p-5`}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-2">Message</h3>
        {campaign.subject && <p className="font-semibold text-sm text-stone-900 dark:text-stone-100 mb-1">{campaign.subject}</p>}
        <p className="text-sm text-stone-700 dark:text-stone-300 whitespace-pre-wrap break-words">{campaign.message}</p>
      </section>
    </div>
  );
};
