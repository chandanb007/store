import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Ban, CheckCircle2, ChevronDown, Circle, Clock, FlaskConical, Loader2, MinusCircle, Play, RotateCcw, Search, Square, XCircle } from "lucide-react";
import * as testService from "../../../services/adminTestService.js";
import { inputClass, panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";

const messageOf = (err) => err.response?.data?.message || "The connection was lost. Please try again.";
const seconds = (ms) => (ms == null ? "" : ms < 1000 ? `${ms} ms` : ms < 60000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);
const when = (date) => new Date(date).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const count = (result, status) => result?.tests.filter((t) => t.status === status).length ?? 0;

const LOOKS = {
  passed: ["Passed", CheckCircle2, "text-emerald-700 dark:text-emerald-400"],
  failed: ["Failed", XCircle, "text-red-700 dark:text-red-400"],
  running: ["Running", Loader2, "text-gold-700 dark:text-gold-400"],
  waiting: ["Waiting", Clock, "text-stone-500 dark:text-stone-400"],
  stopped: ["Stopped", Ban, "text-amber-700 dark:text-amber-400"],
  skipped: ["Skipped", MinusCircle, "text-stone-500 dark:text-stone-400"],
  none: ["Not run yet", Circle, "text-stone-500 dark:text-stone-400"],
};
const Status = ({ status, iconOnly }) => {
  const [label, Icon, color] = LOOKS[status] ?? LOOKS.none;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${color}`}>
      <Icon aria-hidden="true" className={`w-4 h-4 shrink-0 ${status === "running" ? "animate-spin" : ""}`} />
      <span className={iconOnly ? "sr-only" : ""}>{label}</span>
    </span>
  );
};

const Tile = ({ label, value, color = "text-stone-900 dark:text-white" }) => (
  <div className={`${panelClass} p-4`}>
    <p className="text-xs font-semibold text-stone-500 dark:text-stone-400">{label}</p>
    <p className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>{value}</p>
  </div>
);

/** Whether every endpoint of the server has tests of its own. */
const Endpoints = ({ check }) => {
  if (!check) return <p className="text-xs text-stone-500 dark:text-stone-400">Run all tests to see whether every endpoint is tested.</p>;
  const { total, untested } = check;
  if (!untested.length) {
    return <p className="flex items-center gap-1.5 text-xs text-stone-600 dark:text-stone-300"><CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-400" /> All {total} endpoints have in-depth tests.</p>;
  }
  return (
    <section aria-label="Endpoints without tests" className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-amber-950 dark:text-amber-100">
      <h2 className="font-semibold flex items-center gap-2"><AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0" /> {untested.length} of {total} endpoints {untested.length === 1 ? "has" : "have"} no in-depth tests</h2>
      <p className="mt-1">No test gets a successful answer from {untested.length === 1 ? "it" : "them"}, so a mistake there wouldn't be noticed.</p>
      <ul className="mt-2 space-y-1 font-mono text-xs break-all">{untested.map((route) => <li key={route}>{route}</li>)}</ul>
    </section>
  );
};

const TestRow = ({ test }) => (
  <li className="px-4 py-2">
    <div className="flex items-start gap-2">
      <Status status={test.status} iconOnly />
      <div className="min-w-0 flex-1">
        <p className="text-stone-900 dark:text-stone-100 break-words">{test.name}</p>
        {test.group.length > 0 && <p className="text-xs text-stone-500 dark:text-stone-400 break-words">{test.group.join(" › ")}</p>}
      </div>
      <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums whitespace-nowrap">{seconds(test.ms)}</span>
    </div>
    {test.status === "failed" && (
      <div className="mt-2 ml-6 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3">
        <pre className="text-xs whitespace-pre-wrap break-words font-mono text-red-900 dark:text-red-200">{test.error}</pre>
        {test.stack && (
          <details className="mt-2 text-xs text-red-900 dark:text-red-200">
            <summary className="cursor-pointer font-semibold">Where it happened</summary>
            <pre className="mt-1 whitespace-pre-wrap break-all font-mono">{test.stack}</pre>
          </details>
        )}
      </div>
    )}
  </li>
);

const FileCard = ({ file, tests, open, onToggle, onRun, busy }) => {
  const { result } = file;
  const status = result?.status ?? "none";
  const failed = count(result, "failed");
  const done = result?.tests.length ?? 0;
  return (
    <li className={`${panelClass} overflow-hidden ${status === "failed" ? "border-red-300 dark:border-red-900" : ""}`}>
      <div className="flex items-center gap-2 p-3 sm:p-4">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex-1 min-w-0 flex items-start gap-3 text-left cursor-pointer">
          <ChevronDown aria-hidden="true" className={`w-4 h-4 mt-0.5 shrink-0 text-stone-500 dark:text-stone-400 transition-transform ${open ? "" : "-rotate-90"}`} />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-stone-900 dark:text-stone-100">{file.title}</span>
            {file.about && <span className="normal-case block text-xs text-stone-500 dark:text-stone-400">{file.about}</span>}
          </span>
          <span className="flex flex-col items-end gap-0.5 shrink-0">
            <Status status={status} />
            {done > 0 && (
              <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                {failed ? `${failed} of ${done} failed` : plural(done, "test")}{result.ms != null && ` · ${seconds(result.ms)}`}
              </span>
            )}
          </span>
        </button>
        <button type="button" onClick={onRun} disabled={busy} title={`Run ${file.title}`} aria-label={`Run ${file.title}`} className="p-2 rounded-lg border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
          <Play aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>
      {open && (
        <div className="border-t border-stone-200 dark:border-stone-800 text-sm">
          {result?.output && <pre className="m-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-900 dark:text-red-200 whitespace-pre-wrap break-words font-mono max-h-72 overflow-auto">{result.output}</pre>}
          {tests.length > 0
            ? <ul className="divide-y divide-stone-100 dark:divide-stone-800">{tests.map((t, i) => <TestRow key={i} test={t} />)}</ul>
            : !result?.output && <p className="px-4 py-3 text-stone-500 dark:text-stone-400">{["running", "waiting"].includes(status) ? "Results appear here as each test finishes." : "No results yet. Run it to see them."}</p>}
          <p className="px-4 py-2 border-t border-stone-100 dark:border-stone-800 text-xs text-stone-500 dark:text-stone-400 break-all">
            <span className="font-mono">server/test/{file.id}</span>{result && ` · last run ${when(result.ranAt)}`}
          </p>
        </div>
      )}
    </li>
  );
};

/** Runs the server's API tests and shows the results as they come in. Developer mode only. */
export const ApiTests = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState({}); // file -> opened or closed by hand
  const [now, setNow] = useState(Date.now());
  const latest = useRef(0);

  // A slow answer must not replace a newer one.
  const ask = async (request) => {
    const id = ++latest.current;
    const { data: reply } = await request();
    if (id === latest.current) { setData(reply.data); setNow(Date.now()); }
  };
  useEffect(() => { ask(testService.getTests).catch((err) => setError(messageOf(err))); }, []);

  const running = data?.running ?? false;
  useEffect(() => {
    if (!running) return undefined;
    let timer;
    let over = false;
    const next = async () => {
      try {
        await ask(testService.getTests);
        setProblem("");
      } catch (err) {
        setProblem(messageOf(err)); // keeps asking: the server may be restarting
      }
      if (!over) timer = setTimeout(next, 1000);
    };
    timer = setTimeout(next, 700);
    return () => { over = true; clearTimeout(timer); };
  }, [running]);

  if (error) return <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p>;
  if (!data) return <p role="status" className="text-sm text-stone-500 dark:text-stone-400">Loading…</p>;

  const act = async (request) => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      await ask(request);
    } catch (err) {
      setProblem(messageOf(err));
    }
    setBusy(false);
  };
  const start = (files) => { setOpen({}); act(() => testService.run(files)); };

  const { run, files } = data;
  const total = (status) => files.reduce((sum, f) => sum + count(f.result, status), 0);
  const passed = total("passed");
  const failed = total("failed");
  const failedFiles = files.filter((f) => f.result?.status === "failed").map((f) => f.id);

  const inRun = files.filter((f) => run?.files.includes(f.id));
  const doneTests = inRun.reduce((sum, f) => sum + f.result.tests.length, 0);
  // Known from the last run. New tests may make it more than expected.
  const expected = inRun.every((f) => f.result.expected != null)
    ? inRun.reduce((sum, f) => sum + (["running", "waiting"].includes(f.result.status) ? Math.max(f.result.expected, f.result.tests.length) : f.result.tests.length), 0) : null;
  const doneFiles = inRun.filter((f) => !["running", "waiting"].includes(f.result.status)).length;
  const percent = expected ? Math.round((doneTests / expected) * 100) : Math.round((doneFiles / (inRun.length || 1)) * 100);
  const took = run ? new Date(run.finishedAt ?? now) - new Date(run.startedAt) : null;

  const words = search.trim().toLowerCase();
  const visible = files.map((file) => {
    const named = `${file.title} ${file.about} ${file.id}`.toLowerCase().includes(words);
    const tests = (file.result?.tests ?? []).filter((t) =>
      (show === "all" || t.status === show) && (named || `${t.group.join(" ")} ${t.name}`.toLowerCase().includes(words)));
    const matches = show === "all" ? named || tests.length > 0 : tests.length > 0 || (show === "failed" && named && file.result?.status === "failed");
    return { file, tests, matches };
  }).filter((f) => f.matches);
  // What failed comes first, but nothing moves around while tests run.
  const sectionOf = (file) => (!running && file.result?.status === "failed" ? "failed" : file.kind);
  const isOpen = (file) => open[file.id] ?? (file.result?.status === "failed" || Boolean(words) || show === "failed");

  const summary = running
    ? `Running ${plural(run.files.length, "group")}…`
    : !run ? "Press Run all tests to start."
      : { passed: "All of them passed.", failed: "Some tests failed. They're opened below.", stopped: "The last run was stopped before the end." }[run.status];
  const FILTERS = [["all", "All"], ["failed", `Failed (${failed})`], ["passed", `Passed (${passed})`]];

  return (
    <div className="max-w-5xl space-y-4 text-sm text-stone-700 dark:text-stone-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2"><FlaskConical aria-hidden="true" className="w-5 h-5 text-gold-700 dark:text-gold-400" /> API Tests</h1>
          <p>Checks that the store's server works as it should. Your real data isn't touched.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!running && failedFiles.length > 0 && failedFiles.length < files.length && (
            <button type="button" disabled={busy} onClick={() => start(failedFiles)} className={secondaryButton}><RotateCcw aria-hidden="true" className="w-4 h-4" /> Run failed again</button>
          )}
          {running
            ? <button type="button" disabled={busy} onClick={() => act(testService.stop)} className={secondaryButton}><Square aria-hidden="true" className="w-4 h-4" /> Stop</button>
            : <button type="button" disabled={busy || !files.length} onClick={() => start()} className={primaryButton}><Play aria-hidden="true" className="w-4 h-4" /> Run all tests</button>}
        </div>
      </div>

      <section aria-label="Last run" className={`${panelClass} p-4 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3"><Status status={run?.status ?? "none"} /><p role="status">{summary}</p></div>
          {run && <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">{running ? seconds(Math.max(took, 0)) : `${when(run.startedAt)} · took ${seconds(took)}`}</p>}
        </div>
        {running && (
          <div>
            <div role="progressbar" aria-label="Tests done" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
              <div className="h-full rounded-full bg-gold-500 transition-[width] duration-500" style={{ width: `${percent}%` }} />
            </div>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 tabular-nums">{expected ? `${doneTests} of ${expected} tests` : `${plural(doneTests, "test")} done, ${doneFiles} of ${inRun.length} groups`}</p>
          </div>
        )}
      </section>
      {problem && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{problem}</p>}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Tile label="Tests" value={passed + failed + total("skipped")} />
        <Tile label="Passed" value={passed} color={passed ? "text-emerald-700 dark:text-emerald-400" : undefined} />
        <Tile label="Failed" value={failed} color={failed ? "text-red-700 dark:text-red-400" : undefined} />
        <Tile label="Groups" value={files.length} />
      </div>

      {!running && <Endpoints check={data.endpoints} />}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-48">
          <Search aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 dark:text-stone-400" />
          <input type="search" aria-label="Search tests" placeholder="Search tests, such as coupon or refund" value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputClass} pl-9`} />
        </div>
        <div role="group" aria-label="Show" className="flex gap-1">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={show === key} onClick={() => setShow(key)} className={`px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer ${show === key ? "bg-stone-900 text-white dark:bg-gold-500 dark:text-stone-950" : "text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"}`}>{label}</button>
          ))}
        </div>
      </div>

      {[["failed", "Failed"], ["api", "API requests"], ["calculations", "Calculations"]].map(([kind, title]) => {
        const group = visible.filter((v) => sectionOf(v.file) === kind);
        return group.length > 0 && (
          <section key={kind} className="space-y-2">
            <h2 className="font-semibold text-stone-900 dark:text-stone-100">{title}</h2>
            <ul className="space-y-2">
              {group.map(({ file, tests }) => (
                <FileCard key={file.id} file={file} tests={tests} open={isOpen(file)} busy={busy || running}
                  onToggle={() => setOpen({ ...open, [file.id]: !isOpen(file) })} onRun={() => start([file.id])} />
              ))}
            </ul>
          </section>
        );
      })}
      {!visible.length && <p className="py-6 text-center text-stone-500 dark:text-stone-400">{show === "failed" && !words ? "No failed tests." : "No tests match."}</p>}
    </div>
  );
};
