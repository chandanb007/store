import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Megaphone, Plus, RefreshCw } from "lucide-react";
import * as campaignService from "../../../services/admin/campaignService.js";
import { panelClass, primaryButton } from "../notifications/styles.js";
import { CampaignEditor } from "./CampaignEditor.jsx";
import { CampaignDetail } from "./CampaignDetail.jsx";
import { Badge, CHANNEL, Pages, audienceText, errorText, handled, when } from "./shared.jsx";

/** Bulk email and SMS: the list, or one campaign (?id=5), or a new one (?new=1, ?copy=5). */
export const Campaigns = () => {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(null); // the campaign being shown
  const id = params.get("id");
  const copy = params.get("copy");
  const isNew = params.has("new");

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const response = await campaignService.listCampaigns(page);
      setData(response.data.data);
      setError("");
    } catch (err) {
      setError(errorText(err, "The campaigns couldn't be loaded."));
    }
    setLoading(false);
  }, [page]);

  useEffect(() => {
    if (!id && !copy) loadList();
  }, [loadList, id, copy, isNew]);

  useEffect(() => {
    setOpen(null);
    const wanted = id || copy;
    if (!wanted) return undefined;
    let current = true;
    (async () => {
      try {
        const [one, list] = await Promise.all([campaignService.getCampaign(wanted), campaignService.listCampaigns(1)]);
        if (!current) return;
        setData((d) => d ?? list.data.data);
        setData((d) => ({ ...d, channels: list.data.data.channels }));
        setOpen(one.data.data);
        setError("");
      } catch (err) {
        if (current) setError(errorText(err, "The campaign couldn't be loaded."));
      }
    })();
    return () => {
      current = false;
    };
  }, [id, copy]);

  const back = () => setParams({});
  const show = (campaign) => {
    setOpen(campaign);
    if (String(campaign.id) !== id) setParams({ id: String(campaign.id) }, { replace: true });
  };
  const sending = data?.campaigns.some((c) => c.status === "SENDING");
  const listing = !id && !copy && !isNew;
  useEffect(() => {
    if (!listing || !sending) return undefined;
    const timer = setInterval(loadList, 4000);
    return () => clearInterval(timer);
  }, [listing, sending, loadList]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Bulk messages
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400">Send one email or SMS to many customers.</p>
        </div>
        {listing && data && (
          <div className="flex gap-2">
            <button type="button" onClick={loadList} title="Refresh" aria-label="Refresh" className="p-2 rounded-full border border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:text-gold-700 cursor-pointer">
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button type="button" onClick={() => setParams({ new: "1" })} className={primaryButton}><Plus className="w-4 h-4" /> New message</button>
          </div>
        )}
      </div>

      {error && <div role="alert" className="px-4 py-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}
      {!error && ((listing && !data) || ((id || copy) && !open)) && <p className="py-10 text-center text-sm text-stone-500 dark:text-stone-400">Loading...</p>}

      {isNew && data && <CampaignEditor key="new" channels={data.channels} onBack={back} onSaved={show} />}
      {copy && open && (
        <CampaignEditor key={`copy-${copy}`} channels={data.channels} campaign={{ ...open, id: null, name: `${open.name} (copy)`.slice(0, 100) }} onBack={back} onSaved={show} />
      )}
      {id && open && (open.status === "DRAFT"
        ? <CampaignEditor key={`edit-${open.id}`} channels={data.channels} campaign={open} onBack={back} onSaved={show} />
        : <CampaignDetail key={open.id} campaign={open} onChange={setOpen} onBack={back} onCopy={() => setParams({ copy: String(open.id) })} />)}

      {listing && data && (
        <div className={`${panelClass} overflow-x-auto`}>
          {data.campaigns.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-stone-500 dark:text-stone-400">No bulk messages yet. Press "New message" to write the first one.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold text-stone-500 dark:text-stone-400">
                  {["Name", "Type", "Sent to", "Status", "Progress", "Started"].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                {data.campaigns.map((c) => (
                  <tr key={c.id} className="align-top">
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => setParams({ id: String(c.id) })} className="font-semibold text-left text-stone-900 dark:text-stone-100 hover:text-gold-700 hover:underline cursor-pointer">{c.name}</button>
                    </td>
                    <td className="px-4 py-3">{CHANNEL[c.channel]}</td>
                    <td className="px-4 py-3">{audienceText(c.audience)}</td>
                    <td className="px-4 py-3"><Badge status={c.status} /></td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {c.status === "DRAFT" ? "Not sent yet" : `${handled(c)} of ${c.total}`}
                      {c.counts.FAILED > 0 && <span className="block text-xs text-red-700 dark:text-red-400">{c.counts.FAILED} failed</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{when(c.startedAt) || "Not yet"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Pages page={data.page} totalPages={data.totalPages} onChange={setPage} />
        </div>
      )}
    </div>
  );
};
