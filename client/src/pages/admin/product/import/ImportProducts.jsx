import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useDropzone } from "react-dropzone";
import { AlertTriangle, ArrowLeft, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { getCategories } from "../../../../services/categoryService.js";
import * as productService from "../../../../services/productService.js";
import { hintClass, inputClass, panelClass, primaryButton, secondaryButton } from "../../notifications/styles.js";
import { rupees } from "../productData.js";
import { shrinkPhoto } from "../shrinkPhoto.js";
import { matchPhotos } from "./matchPhotos.js";
import { isSheet, readSheetFile } from "./sheetFile.js";
import { downloadBlank, downloadProducts } from "./sheets.js";

const PRODUCTS_AT_A_TIME = 25;
const PHOTOS_AT_A_TIME = 10;
const MAX_PHOTO = 5 * 1024 * 1024;
const SHOWN = 100; // more lines than this only slow the page down
const messageOf = (err) => err.response?.data?.message || "The connection was lost. Please try again.";
const count = (n, word, many = `${word}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? word : many}`;
const lineText = (lines) => (lines.length === 1 ? `Line ${lines[0]}` : `Lines ${lines[0]}–${lines.at(-1)}`);
const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

// The server allows a number of changes per minute: wait for the next minute instead of failing.
const patiently = async (send) => {
  for (let tries = 0; ; tries += 1) {
    try {
      return await send();
    } catch (err) {
      if (err.response?.status !== 429 || tries >= 8) throw err;
      await new Promise((resolve) => setTimeout(resolve, 10000));
    }
  }
};

const KINDS = [
  ["error", "To fix", "text-red-700 dark:text-red-400"],
  ["create", "New", "text-emerald-700 dark:text-emerald-400"],
  ["update", "Changed", "text-sky-700 dark:text-sky-400"],
  ["same", "No change", "text-stone-600 dark:text-stone-400"],
];

const What = ({ product }) => {
  if (product.action === "error") {
    return <ul className="space-y-0.5 text-red-700 dark:text-red-400">{product.errors.map((e, i) => <li key={i}>Line {e.line}: {e.text}</li>)}</ul>;
  }
  if (product.action === "same") return "Already like this";
  if (product.action === "update") {
    return <ul className="space-y-0.5">{product.changes.slice(0, 6).map((c) => <li key={c}>{c}</li>)}{product.changes.length > 6 && <li>and {product.changes.length - 6} more</li>}</ul>;
  }
  const price = product.low === product.high ? rupees(product.low) : `${rupees(product.low)} – ${rupees(product.high)}`;
  return `${product.category} · ${product.options > 1 ? `${product.options} options · ` : ""}${price} · ${product.stock} in stock`;
};

/** Adds or changes many products from an Excel or CSV sheet: choose, check, import. */
export const ImportProducts = () => {
  const [sheet, setSheet] = useState(null); // { name, grid }
  const [photos, setPhotos] = useState([]);
  const [plan, setPlan] = useState(null);
  const [choices, setChoices] = useState({}); // new category -> an existing one to use instead
  const [categories, setCategories] = useState([]);
  const [show, setShow] = useState("");
  const [busy, setBusy] = useState(""); // what is happening
  const [problem, setProblem] = useState("");
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    getCategories({ pageSize: 100 }).then((r) => setCategories(r.data.data.categories.filter((c) => !c.deletedAt).sort((a, b) => a.name.localeCompare(b.name)))).catch(() => {});
  }, []);

  const latest = useRef(0);
  const check = async (nextSheet, nextChoices) => {
    const mine = (latest.current += 1);
    setBusy("Checking your sheet…");
    setProblem("");
    try {
      const { data } = await productService.checkImport({ grid: nextSheet.grid, categories: nextChoices });
      if (mine !== latest.current) return;
      setPlan(data.data);
      setShow("");
    } catch (err) {
      if (mine !== latest.current) return;
      setPlan(null);
      setProblem(messageOf(err));
    }
    setBusy("");
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    disabled: Boolean(busy || progress),
    onDrop: async (files) => {
      setResult(null);
      setProblem("");
      const sheets = files.filter(isSheet);
      const images = files.filter((f) => !isSheet(f) && /^image\/(jpeg|png|webp|gif|avif)$/.test(f.type));
      const others = files.length - sheets.length - images.length;
      if (sheets.length > 1) return setProblem("Choose one sheet at a time.");
      if (images.length) setPhotos((old) => [...old.filter((p) => !images.some((i) => i.name === p.name)), ...images]);
      if (sheets.length) {
        try {
          setBusy("Reading your sheet…");
          const next = { name: sheets[0].name, grid: await readSheetFile(sheets[0]) };
          setSheet(next);
          setChoices({});
          await check(next, {});
        } catch (err) {
          setSheet(null);
          setPlan(null);
          setBusy("");
          setProblem(err.message);
        }
      } else if (others) setProblem("Choose an Excel (.xlsx) or CSV file, and JPG, PNG, WebP, GIF or AVIF photos.");
      return undefined;
    },
  });

  const products = plan?.products ?? [];
  const totals = Object.fromEntries(KINDS.map(([kind]) => [kind, products.filter((p) => p.action === kind).length]));
  const { matched, missing, unused } = useMemo(() => matchPhotos(products, photos), [plan, photos]);
  const withPhotos = products.filter((p) => p.action !== "error" && matched.has(p.key));
  const toSave = products.filter((p) => p.action === "create" || p.action === "update");
  const work = new Set([...toSave, ...withPhotos]).size;
  const newCategories = useMemo(() => {
    const names = new Map();
    for (const p of products) if (p.newCategory) names.set(p.newCategory.toLowerCase(), p.newCategory);
    return names;
  }, [plan]);
  const [asked, setAsked] = useState([]); // categories the sheet had that the store doesn't
  useEffect(() => {
    if (!Object.keys(choices).length) setAsked([...newCategories.values()]);
  }, [newCategories]);

  // Closing the page halfway leaves the rest of the sheet undone.
  useEffect(() => {
    if (!progress) return undefined;
    const warn = (e) => e.preventDefault();
    const onLink = (e) => {
      if (!e.target.closest?.("a[href]") || window.confirm("The import is still running. Leave and stop it here? What is already imported stays.")) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", onLink, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", onLink, true);
    };
  }, [Boolean(progress)]);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);

  const run = async () => {
    setProblem("");
    const done = { create: 0, update: 0, photos: 0, failed: [] };
    const ids = new Map(products.filter((p) => p.id).map((p) => [p.key, p.id]));
    const photoCount = withPhotos.reduce((sum, p) => sum + matched.get(p.key).length, 0);
    const steps = toSave.length + photoCount;
    let at = 0;
    const move = (n, text) => setProgress({ percent: Math.round(((at += n) / steps) * 100), text });
    move(0, "Saving products…");

    for (const group of chunks(toSave, PRODUCTS_AT_A_TIME)) {
      if (!open.current) return;
      const lines = group.flatMap((p) => p.lines);
      try {
        const { data } = await patiently(() => productService.runImport({
          grid: [sheet.grid[plan.titleLine - 1], ...lines.map((line) => sheet.grid[line - 1])],
          lines: [plan.titleLine, ...lines],
          categories: choices,
          seen: Object.assign({}, ...group.map((p) => p.seen)),
        }));
        for (const p of data.data.products) {
          if (p.action === "error") done.failed.push(...p.errors.map((e) => ({ name: p.name, text: `Line ${e.line}: ${e.text}` })));
          else {
            ids.set(p.key, p.id);
            if (p.action !== "same") done[p.action] += 1;
          }
        }
      } catch (err) {
        done.failed.push(...group.map((p) => ({ name: p.name, text: messageOf(err) })));
      }
      move(group.length, "Saving products…");
    }

    const uploads = withPhotos.filter((p) => ids.has(p.key)).flatMap((p) => matched.get(p.key).map((file) => ({ productId: ids.get(p.key), name: p.name, file })));
    for (const group of chunks(uploads, PHOTOS_AT_A_TIME)) {
      if (!open.current) return;
      const ready = (await Promise.all(group.map(async (u) => ({ ...u, file: await shrinkPhoto(u.file) })))).filter((u) => {
        if (u.file.size <= MAX_PHOTO) return true;
        done.failed.push({ name: u.name, text: `${u.file.name} is larger than 5 MB.` });
        return false;
      });
      const send = async (list) => { done.photos += (await patiently(() => productService.addPhotos(list))).data.data.added; };
      try {
        if (ready.length) await send(ready);
      } catch {
        // One bad photo refuses the whole group: try them one by one.
        for (const one of ready) {
          try {
            await send([one]);
          } catch (err) {
            done.failed.push({ name: one.name, text: `${one.file.name}: ${messageOf(err)}` });
          }
        }
      }
      move(group.length, "Adding photos…");
    }
    setProgress(null);
    setResult(done);
    setSheet(null);
    setPlan(null);
    setPhotos([]);
    setChoices({});
  };

  const download = async (make) => {
    setProblem("");
    setBusy("Preparing the file…");
    try {
      await make();
    } catch (err) {
      setProblem(messageOf(err));
    }
    setBusy("");
  };

  const listed = products.filter((p) => !show || p.action === show);
  return (
    <div className="max-w-4xl space-y-4 text-sm text-stone-700 dark:text-stone-300">
      <Link to="/admin/products" className="inline-flex items-center gap-1.5 font-semibold capitalize"><ArrowLeft className="w-4 h-4" /> All products</Link>
      <div>
        <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100">Import many products</h1>
        <p>Add new products or change prices and stock with an Excel sheet. You see what will happen before anything is saved.</p>
      </div>

      {!progress && (
        <>
          <section className={`${panelClass} p-4 sm:p-5 space-y-3`}>
            <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">1. Get a sheet and fill it in</h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={Boolean(busy)} onClick={() => download(downloadBlank)} className={secondaryButton}><Download className="w-4 h-4" /> Blank sheet for new products</button>
              <button type="button" disabled={Boolean(busy)} onClick={() => download(downloadProducts)} className={secondaryButton}><Download className="w-4 h-4" /> My products, to change them</button>
            </div>
            <p className={hintClass}>Both have an example and help inside. Your own sheet works too, if it has titles such as Product name, Category, Price and Stock.</p>
          </section>

          <section className={`${panelClass} p-4 sm:p-5 space-y-3`}>
            <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">2. Choose the sheet, and photos if you have them</h2>
            <div {...getRootProps({ role: "button", "aria-label": "Choose a sheet and photos" })} className={`flex flex-col items-center gap-2 p-8 rounded-xl border-2 border-dashed text-center cursor-pointer ${isDragActive ? "border-gold-500 bg-gold-500/10" : "border-stone-300 dark:border-stone-700 hover:border-gold-500"}`}>
              <input {...getInputProps({ "aria-label": "Choose a sheet and photos" })} />
              {busy ? <Loader2 className="w-7 h-7 animate-spin" /> : sheet ? <FileSpreadsheet className="w-7 h-7" /> : <Upload className="w-7 h-7" />}
              <span role="status" className="font-semibold text-stone-900 dark:text-stone-100">{busy || (sheet ? sheet.name : "Drop files here, or click to choose")}</span>
              {!busy && <span className="text-xs">{sheet ? "Changed the sheet? Save it and drop it here again." : "Excel (.xlsx) or CSV, plus photos"}</span>}
            </div>
            {photos.length > 0 && (
              <p className={hintClass}>{count(photos.length, "photo")} chosen. <button type="button" onClick={() => setPhotos([])} className="font-semibold underline cursor-pointer">Remove photos</button></p>
            )}
            {problem && <p role="alert" className="text-red-700 dark:text-red-400 font-semibold">{problem}</p>}
          </section>
        </>
      )}

      {plan && !progress && (
        <section className={`${panelClass} p-4 sm:p-5 space-y-4`}>
          <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">3. Check and import</h2>
          {plan.ignored.length > 0 && <p className="text-amber-800 dark:text-amber-300">These columns aren't used: {plan.ignored.join(", ")}. For an option such as weight, name the column "Option: Weight".</p>}

          {asked.length > 0 && (
            <div className="space-y-2">
              <p className="font-semibold text-stone-900 dark:text-stone-100">You don't have {asked.length === 1 ? "this category" : "these categories"} yet:</p>
              {asked.map((name) => (
                <label key={name} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-32">{name}</span>
                  <select
                    value={choices[name.toLowerCase()] ?? ""}
                    disabled={Boolean(busy)}
                    onChange={(e) => {
                      const next = { ...choices, [name.toLowerCase()]: e.target.value };
                      setChoices(next);
                      check(sheet, next);
                    }}
                    className={`${inputClass} max-w-64`}
                  >
                    <option value="">Create it</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>Use {c.name} instead</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}

          {photos.length > 0 && (
            <div className="space-y-1">
              <p>{count(photos.length - unused.length, "photo")} matched to {count(matched.size, "product")}.</p>
              {unused.length > 0 && <p className="text-amber-800 dark:text-amber-300">Not matched, so left out: {unused.slice(0, 8).map((p) => p.name).join(", ")}{unused.length > 8 ? ` and ${unused.length - 8} more` : ""}. Write the file name in the Photos column, or name the photo after the product.</p>}
            </div>
          )}
          {missing.length > 0 && (
            <p className="text-amber-800 dark:text-amber-300">
              {count(missing.length, "photo")} named in the sheet {missing.length === 1 ? "hasn't" : "haven't"} been chosen: {missing.slice(0, 5).map((m) => m.name).join(", ")}{missing.length > 5 ? ` and ${missing.length - 5} more` : ""}. Drop {missing.length === 1 ? "it" : "them"} above, or import without.
            </p>
          )}

          <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
            {[["", "All", ""], ...KINDS].filter(([kind]) => !kind || totals[kind]).map(([kind, label, colour]) => (
              <button key={kind} type="button" aria-pressed={show === kind} onClick={() => setShow(kind)} className={`px-3 py-1.5 rounded-full border font-semibold cursor-pointer ${colour} ${show === kind ? "border-gold-500 bg-gold-500/10" : "border-stone-300 dark:border-stone-700"}`}>
                {label} {kind ? totals[kind] : products.length}
              </button>
            ))}
          </div>

          <div className="overflow-auto max-h-[28rem] border-y border-stone-200 dark:border-stone-800">
            <table className="w-full text-left">
              <tbody>
                {[...listed].sort((a, b) => (b.action === "error") - (a.action === "error")).slice(0, SHOWN).map((p) => {
                  const [, label, colour] = KINDS.find(([kind]) => kind === p.action);
                  return (
                    <tr key={p.key} className="block py-2 sm:py-0 sm:table-row border-t first:border-t-0 border-stone-100 dark:border-stone-800 align-top">
                      <th scope="row" className="block sm:table-cell sm:py-2 pr-3 min-w-36">
                        <span className="block font-semibold text-stone-900 dark:text-stone-100 break-words">{p.name || "No name"}</span>
                        <span className="block text-xs font-normal">{lineText(p.lines)}{matched.has(p.key) ? ` · ${count(matched.get(p.key).length, "photo")}` : ""}</span>
                      </th>
                      <td className={`block sm:table-cell sm:py-2 pr-3 font-semibold whitespace-nowrap ${colour}`}>{label}</td>
                      <td className="block sm:table-cell sm:py-2 min-w-48"><What product={p} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {listed.length > SHOWN && <p className={`${hintClass} py-2`}>The first {SHOWN} of {listed.length} are listed.</p>}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={Boolean(busy) || work === 0} onClick={run} className={primaryButton}>{work ? `Import ${count(work, "product")}` : "Nothing to import"}</button>
            {totals.error > 0 && <span>{count(totals.error, "product")} to fix {totals.error === 1 ? "is" : "are"} left out. You can correct the sheet and import it again: what's already in is recognised.</span>}
          </div>
        </section>
      )}

      {progress && (
        <section className={`${panelClass} p-6 space-y-3`} aria-live="polite">
          <p className="font-semibold text-stone-900 dark:text-stone-100">{progress.text} {progress.percent}%</p>
          <div role="progressbar" aria-label="Import" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} className="h-2 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden"><div className="h-full bg-gold-500 transition-all" style={{ width: `${progress.percent}%` }} /></div>
          <p className={hintClass}>Keep this page open until it's finished.</p>
        </section>
      )}

      {result && (
        <section role="status" className={`${panelClass} p-5 space-y-3`}>
          <p className="flex items-center gap-2 text-base font-semibold text-stone-900 dark:text-stone-100">
            {result.failed.length ? <AlertTriangle className="w-5 h-5 text-amber-600" /> : <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
            {count(result.create, "product")} added, {result.update} changed{result.photos ? `, ${count(result.photos, "photo")} added` : ""}.
          </p>
          {result.failed.length > 0 && (
            <div>
              <p className="font-semibold">Not done:</p>
              <ul className="list-disc pl-5 max-h-60 overflow-auto">{result.failed.map((f, i) => <li key={i}><b>{f.name}</b>: {f.text}</li>)}</ul>
              <p className={hintClass}>Correct these and import the sheet again. Products that are already in are recognised, so nothing is added twice.</p>
            </div>
          )}
          <Link to="/admin/products" className={primaryButton}>See products</Link>
        </section>
      )}
    </div>
  );
};
