import { useEffect, useState } from "react";
import { ExternalLink, FileText, Pencil } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import { PolicyText } from "../../../components/PolicyText.jsx";
import * as policyService from "../../../services/policyService.js";
import { hintClass, inputClass, panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";
import { DetailsForm } from "./DetailsForm.jsx";

const messageOf = (err) => err.response?.data?.message || "The connection was lost. Please try again.";
const stateOf = (page) => {
  if (!page.publishedAt) return ["Not published", "text-stone-600 dark:text-stone-400"];
  return page.changed ? ["Changes to publish", "text-amber-700 dark:text-amber-400"] : ["In your store", "text-emerald-700 dark:text-emerald-400"];
};

/** The owner writes, checks and publishes the policy pages here. */
export const Policies = () => {
  const { addNotification } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [details, setDetails] = useState(false);
  const [selected, setSelected] = useState("contact");
  const [text, setText] = useState(null); // the wording being changed, null when only reading
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    policyService.getOverview().then((r) => setData(r.data.data)).catch((err) => setError(messageOf(err)));
  }, []);

  const act = async (request, after) => {
    setBusy(true);
    try {
      const { data: reply } = await request();
      setData(reply.data);
      addNotification("success", reply.message);
      after?.();
    } catch (err) {
      addNotification("error", messageOf(err));
    }
    setBusy(false);
  };
  const leaveText = () => text === null || text === page.text || window.confirm("Leave without saving your wording?");

  if (error) return <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p>;
  if (!data) return <p role="status" className="text-sm text-stone-500 dark:text-stone-400">Loading…</p>;
  const page = data.pages.find((p) => p.key === selected);
  const waiting = data.pages.filter((p) => !p.publishedAt || p.changed);
  const editingDetails = details || !data.answers;

  return (
    <div className="max-w-5xl space-y-4 text-sm text-stone-700 dark:text-stone-300">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2"><FileText className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Policy pages</h1>
          <p>{data.answers ? "Check each page, then publish it. Customers find them at the bottom of your store." : "Answer these questions and the pages are written for you. Nothing is shown to customers until you publish it."}</p>
        </div>
        {!editingDetails && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => leaveText() && (setText(null), setDetails(true))} className={secondaryButton}><Pencil className="w-4 h-4" /> Change details</button>
            {waiting.length > 0 && text === null && (
              <button type="button" disabled={busy} onClick={() => act(() => policyService.publish(waiting.map((p) => p.key)))} className={primaryButton}>
                Publish {waiting.length === data.pages.length ? `all ${waiting.length} pages` : waiting.length === 1 ? waiting[0].title.toLowerCase() : `${waiting.length} pages`}
              </button>
            )}
          </div>
        )}
      </div>

      {data.warning && <p role="alert" className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900">{data.warning}</p>}

      {editingDetails ? (
        <DetailsForm
          answers={data.answers}
          onClose={() => setDetails(false)}
          onSaved={(reply) => { setData(reply.data); setDetails(false); addNotification("success", reply.message); window.scrollTo({ top: 0 }); }}
        />
      ) : (
        <div className="grid lg:grid-cols-[15rem_1fr] gap-4 items-start">
          <ul className={`${panelClass} p-2`}>
            {data.pages.map((p) => {
              const [label, colour] = stateOf(p);
              return (
                <li key={p.key}>
                  <button type="button" aria-current={p.key === selected} onClick={() => leaveText() && (setText(null), setSelected(p.key))} className={`w-full text-left px-3 py-2 rounded-lg cursor-pointer ${p.key === selected ? "bg-gold-500/15" : "hover:bg-stone-100 dark:hover:bg-stone-800"}`}>
                    <span className="block font-semibold text-stone-900 dark:text-stone-100">{p.title}</span>
                    <span className={`block text-xs ${colour}`}>{label}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          <section className={`${panelClass} p-4 sm:p-6 space-y-4 min-w-0`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">{page.title}</h2>
              {text === null && (
                <div className="flex flex-wrap gap-2">
                  {page.publishedAt && <a href={`/policies/${page.key}`} target="_blank" rel="noreferrer" className={secondaryButton}><ExternalLink className="w-4 h-4" /> See it</a>}
                  {page.publishedAt && <button type="button" disabled={busy} onClick={() => window.confirm(`Take "${page.title}" out of your store?`) && act(() => policyService.unpublish(page.key))} className={secondaryButton}>Take down</button>}
                  <button type="button" onClick={() => setText(page.text)} className={secondaryButton}><Pencil className="w-4 h-4" /> Change wording</button>
                  {stateOf(page)[0] !== "In your store" && <button type="button" disabled={busy} onClick={() => act(() => policyService.publish([page.key]))} className={primaryButton}>Publish this page</button>}
                </div>
              )}
            </div>
            {page.custom && text === null && (
              <p className={hintClass}>
                This is your own wording, so "Change details" doesn't alter it.{" "}
                <button type="button" disabled={busy} onClick={() => window.confirm("Replace your wording with the standard one?") && act(() => policyService.saveText(page.key, null))} className="underline font-semibold cursor-pointer">Use the standard wording</button>
              </p>
            )}
            {text === null ? <PolicyText text={page.text} /> : (
              <div className="space-y-3">
                <textarea aria-label="Wording" rows={22} maxLength={20000} value={text} onChange={(e) => setText(e.target.value)} className={`${inputClass} leading-relaxed`} />
                <p className={hintClass}>Start a line with ## for a heading or - for a list. Leave an empty line between paragraphs.</p>
                <div className="flex gap-2">
                  <button type="button" disabled={busy || !text.trim() || text === page.text} onClick={() => act(() => policyService.saveText(page.key, text), () => setText(null))} className={primaryButton}>Save wording</button>
                  <button type="button" onClick={() => leaveText() && setText(null)} className={secondaryButton}>Cancel</button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
      {!editingDetails && <p className={hintClass}>The standard wording follows how your store works, but it isn't legal advice. Have someone who knows the law check it before you rely on it.</p>}
    </div>
  );
};
