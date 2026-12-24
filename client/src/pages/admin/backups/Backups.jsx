import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, DatabaseBackup, Download, Info, Loader2, RotateCcw, Trash2 } from "lucide-react";
import * as backupService from "../../../services/admin/backupService.js";
import { saveDownload } from "../../../helpers/download.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";

const messageOf = (err) => err.response?.data?.message || "The connection was lost. Please try again.";
const sizeText = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
// The schedule runs on Indian time, so everything here is shown in it.
const when = (date) => new Date(date).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const KINDS = { auto: "Automatic", manual: "Made by you", "before-restore": "Made before a restore", other: "Older copy" };
const COUNTED = [["orders", "Orders"], ["accounts", "Accounts"], ["products", "Products"], ["reviews", "Reviews"]];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const iconButton = "p-2 rounded-lg border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

const Schedule = ({ data, busy, onSave }) => {
  const [form, setForm] = useState({ ...data.schedule, keep: String(data.schedule.keep) });
  const set = (values) => setForm({ ...form, ...values });
  const changed = Object.keys(data.schedule).some((key) => String(form[key]) !== String(data.schedule[key]));
  const { last, next, problem } = data;
  return (
    <section aria-labelledby="automatic" className={`${panelClass} p-4 sm:p-5`}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave({ ...form, keep: Number(form.keep) }); }}>
        <div>
          <h2 id="automatic" className="text-base font-semibold text-stone-900 dark:text-stone-100">Automatic backup</h2>
          <p>{data.schedule.enabled && next ? <>Next one: <strong className="text-stone-900 dark:text-stone-100">{when(next)}</strong></> : "Off. Turn it on and choose when it runs."}</p>
        </div>
        {problem && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{problem}</p>}
        {last && (last.ok
          ? <p className="flex items-start gap-2"><CheckCircle2 aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700 dark:text-emerald-400" /> Last one worked, {when(last.at)}.</p>
          : <p role="alert" className="flex items-start gap-2 font-semibold text-red-700 dark:text-red-400"><AlertTriangle aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" /> <span>The last one failed, {when(last.at)}. {last.problem}{data.schedule.enabled && " It's tried again every 10 minutes."}</span></p>)}

        <label className="flex items-center gap-2 font-semibold text-stone-900 dark:text-stone-100 cursor-pointer w-fit">
          <input type="checkbox" checked={form.enabled} onChange={(e) => set({ enabled: e.target.checked })} className="w-4 h-4 accent-gold-600" /> Back up automatically
        </label>
        {form.enabled && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label><span className={labelClass}>How often</span>
              <select value={form.every} onChange={(e) => set({ every: e.target.value })} className={inputClass}>
                <option value="day">Every day</option><option value="week">Every week</option><option value="month">Every month</option>
              </select></label>
            {form.every === "week" && (
              <label><span className={labelClass}>Day</span>
                <select value={form.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })} className={inputClass}>{WEEKDAYS.map((name, i) => <option key={name} value={i}>{name}</option>)}</select></label>
            )}
            {form.every === "month" && (
              <label><span className={labelClass}>Date</span>
                <select value={form.day} onChange={(e) => set({ day: Number(e.target.value) })} className={inputClass}>{Array.from({ length: 28 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
            )}
            <label><span className={labelClass}>Time</span>
              <input type="time" required value={form.time} onChange={(e) => set({ time: e.target.value })} className={inputClass} />
              <span className={`block ${hintClass}`}>Indian time</span></label>
            <label><span className={labelClass}>How many to keep</span>
              <input type="number" required min={1} max={365} value={form.keep} onChange={(e) => set({ keep: e.target.value })} className={inputClass} />
              <span className={`block ${hintClass}`}>The oldest automatic ones are then deleted. Yours never are.</span></label>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || !changed} className={primaryButton}>Save</button>
          <p className={hintClass}>The server has to be running. If it was off at that time, the backup is made as soon as it starts.</p>
        </div>
      </form>
    </section>
  );
};

/** Shows what restoring a backup would change, and asks to type RESTORE. */
const RestoreDialog = ({ backup, onClose, onRestore }) => {
  const [changes, setChanges] = useState(null);
  const [problem, setProblem] = useState("");
  const [typed, setTyped] = useState("");
  useEffect(() => {
    let open = true;
    backupService.checkRestore(backup.name).then((r) => open && setChanges(r.data.data)).catch((err) => open && setProblem(messageOf(err)));
    return () => { open = false; };
  }, [backup.name]);
  const sure = typed.trim().toUpperCase() === "RESTORE";
  return (
    <div className="fixed inset-0 z-50 bg-stone-950/50 overflow-y-auto" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="min-h-full flex items-center justify-center p-4">
        <form role="dialog" aria-modal="true" aria-labelledby="restore-backup" onSubmit={(e) => { e.preventDefault(); if (changes && sure) onRestore(backup.name); }}
          className="w-full max-w-lg rounded-2xl bg-white dark:bg-stone-900 p-6 shadow-xl space-y-3 text-sm text-stone-700 dark:text-stone-300">
          <h2 id="restore-backup" className="text-base font-semibold text-stone-900 dark:text-stone-100">Restore the backup of {when(backup.madeAt)}?</h2>
          {problem && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{problem}</p>}
          {!changes && !problem && <p role="status" className="flex items-center gap-2"><Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Checking the backup…</p>}
          {changes && (
            <>
              <p>Your store goes back to how it was then. <strong className="text-stone-900 dark:text-stone-100">Everything added or changed since is removed.</strong></p>
              <table className="w-full tabular-nums">
                <thead><tr className="text-xs text-stone-500 dark:text-stone-400"><th scope="col" className="text-left font-semibold py-1"><span className="sr-only">What</span></th><th scope="col" className="text-right font-semibold">Now</th><th scope="col" className="text-right font-semibold">In the backup</th><th scope="col" className="text-right font-semibold">You'd lose</th></tr></thead>
                <tbody>{COUNTED.map(([key, label]) => (
                  <tr key={key} className="border-t border-stone-100 dark:border-stone-800"><th scope="row" className="text-left font-normal py-1.5">{label}</th><td className="text-right">{changes.now[key]}</td><td className="text-right">{changes.backup[key]}</td>
                    <td className={`text-right font-semibold ${changes.lost[key] ? "text-red-700 dark:text-red-400" : ""}`}>{changes.lost[key]}</td></tr>
                ))}</tbody>
              </table>
              <ul className="list-disc pl-5 space-y-1">
                <li>Today's database is saved first, so you can come back to it.</li>
                <li>Passwords and staff access go back too.{!changes.sameSignIn && <strong className="text-stone-900 dark:text-stone-100"> You'll be signed out and need the password from that time.</strong>}</li>
                {changes.lost.orders > 0 && <li>New orders can get the same numbers as the ones you lose.</li>}
                <li>Photos and saved settings stay as they are now.</li>
                {changes.updates > 0 && <li>This backup is from an older version of the store. It's brought up to date for you.</li>}
              </ul>
              <label className="block"><span className={labelClass}>Type RESTORE to confirm</span>
                <input autoFocus autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className={inputClass} /></label>
            </>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={secondaryButton}>Cancel</button>
            {changes && <button type="submit" disabled={!sure} className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">Restore this backup</button>}
          </div>
        </form>
      </div>
    </div>
  );
};

/** Copies of the database: by hand, and at the time the owner chose. */
export const Backups = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState("");
  const [deleting, setDeleting] = useState(null);
  const [restoring, setRestoring] = useState(null);

  // what: the button that is busy. request returns the new overview, or nothing.
  const act = async (what, request, message) => {
    setBusy(what);
    setError("");
    setDone("");
    try {
      const reply = await request();
      if (reply) setData(reply.data.data);
      if (message) setDone(message);
    } catch (err) {
      setError(err.response || !err.message || err.isAxiosError ? messageOf(err) : err.message);
    }
    setBusy("");
  };
  useEffect(() => { act("load", backupService.getBackups); }, []);

  if (!data) return error ? <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p> : <p role="status" className="text-sm text-stone-500 dark:text-stone-400">Loading…</p>;
  const { backups, folder, lastRestore } = data;
  const total = backups.reduce((sum, b) => sum + b.bytes, 0);

  return (
    <div className="max-w-4xl space-y-4 text-sm text-stone-700 dark:text-stone-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2"><DatabaseBackup aria-hidden="true" className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Backups</h1>
          <p>Copies of your database: products, orders, customers, coupons and reviews.</p>
        </div>
        <button type="button" disabled={Boolean(busy)} onClick={() => act("make", backupService.backUpNow, "The backup is ready and was checked.")} className={primaryButton}>
          {busy === "make" ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <DatabaseBackup aria-hidden="true" className="w-4 h-4" />} {busy === "make" ? "Backing up…" : "Back up now"}
        </button>
      </div>
      {error && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{error}</p>}
      {done && <p role="status" className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-400"><CheckCircle2 aria-hidden="true" className="w-4 h-4" /> {done}</p>}

      {busy === "restore" && <p role="status" className="flex items-center gap-2 font-semibold"><Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> Restoring. Keep this page open…</p>}

      <Schedule key={JSON.stringify(data.schedule)} data={data} busy={Boolean(busy)}
        onSave={(schedule) => act("save", () => backupService.saveSchedule(schedule), schedule.enabled ? "Automatic backup is on." : "Automatic backup is off.")} />

      <section aria-labelledby="saved" className="space-y-2">
        <h2 id="saved" className="font-semibold text-stone-900 dark:text-stone-100">Saved backups {backups.length > 0 && <span className="font-normal text-stone-500 dark:text-stone-400">({backups.length}, {sizeText(total)})</span>}</h2>
        {lastRestore && <p className="text-xs">Last restored {when(lastRestore.at)}, from {lastRestore.name}. The database from just before is saved as {lastRestore.safety}.</p>}
        {!backups.length && <p className={`${panelClass} p-4`}>None yet. Press Back up now to make the first.</p>}
        {backups.length > 0 && (
          <ul className={`${panelClass} divide-y divide-stone-100 dark:divide-stone-800`}>
            {backups.map((backup) => (
              <li key={backup.name} className="flex items-center gap-2 p-3 sm:px-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-stone-900 dark:text-stone-100">{when(backup.madeAt)}</p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 break-all">{KINDS[backup.kind]} · {sizeText(backup.bytes)} · {backup.name}</p>
                </div>
                <button type="button" disabled={Boolean(busy)} title="Download" aria-label={`Download the backup of ${when(backup.madeAt)}`} onClick={() => act("download", () => saveDownload(() => backupService.download(backup.name), backup.name))} className={iconButton}><Download aria-hidden="true" className="w-4 h-4" /></button>
                <button type="button" disabled={Boolean(busy)} title="Restore" aria-label={`Restore the backup of ${when(backup.madeAt)}`} onClick={() => setRestoring(backup)} className={iconButton}><RotateCcw aria-hidden="true" className="w-4 h-4" /></button>
                <button type="button" disabled={Boolean(busy)} title="Delete" aria-label={`Delete the backup of ${when(backup.madeAt)}`} onClick={() => setDeleting(backup)} className={iconButton}><Trash2 aria-hidden="true" className="w-4 h-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Good to know" className={`${panelClass} p-4 flex items-start gap-3`}>
        <Info aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-gold-700 dark:text-gold-400" />
        <div className="space-y-2">
          <p><strong className="text-stone-900 dark:text-stone-100">Keep a copy somewhere else.</strong> These are on the same computer as the store, so download one now and then. It holds your customers' details: keep it private.</p>
          <p>Photos and saved settings, such as the theme and policy pages, aren't in it. Copy the server's <code>uploads</code> and <code>data</code> folders for those.</p>
          <p>To restore a backup you downloaded earlier, copy it into the folder below and reload this page.</p>
          <p className="text-xs text-stone-500 dark:text-stone-400 break-all">Saved in {folder}</p>
        </div>
      </section>

      {restoring && (
        <RestoreDialog key={restoring.name} backup={restoring} onClose={() => setRestoring(null)}
          onRestore={(name) => { setRestoring(null); act("restore", () => backupService.restore(name), "The backup is restored. Reload other open pages to see it."); }} />
      )}
      {deleting && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4" onKeyDown={(e) => e.key === "Escape" && setDeleting(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="delete-backup" className="w-full max-w-md rounded-2xl bg-white dark:bg-stone-900 p-6 shadow-xl space-y-3 text-sm text-stone-700 dark:text-stone-300">
            <h2 id="delete-backup" className="text-base font-semibold text-stone-900 dark:text-stone-100">Delete this backup for good?</h2>
            <p>{when(deleting.madeAt)}, {sizeText(deleting.bytes)}. It can't be brought back.{backups.length === 1 && " It's your only backup."}</p>
            <p className="text-xs break-all">{deleting.name}</p>
            <div className="flex justify-end gap-2">
              <button type="button" autoFocus onClick={() => setDeleting(null)} className={secondaryButton}>Cancel</button>
              <button type="button" onClick={() => { const { name } = deleting; setDeleting(null); act("delete", () => backupService.remove(name), "The backup was deleted."); }} className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-semibold cursor-pointer">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
