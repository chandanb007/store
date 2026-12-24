import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Loader2, Plus } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import { createCategory, getCategories } from "../../../services/categoryService.js";
import * as productService from "../../../services/productService.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";
import { FieldError, OptionsEditor, errorProps } from "./OptionsEditor.jsx";
import { PhotoPicker } from "./PhotoPicker.jsx";
import { newOption, removeOption } from "./options.js";
import { GST_RATES, emptyForm, findErrors, formFrom, removedRows, rupees, toFormData, variantName } from "./productData.js";

const LIST = "/admin/products";
const DRAFT = "admin_product_draft";
const LEAVE = "Leave this page? Your changes haven't been saved.";
const MAX_PHOTOS = 50; // the server's limit for one save
const messageOf = (err) => err.response?.data?.message || (err.code === "ECONNABORTED" ? "Saving took too long. Check your connection and try again." : "Something went wrong. Please try again.");

// What was typed for a new product, in case the page is closed. Photos can't be kept.
const readDraft = () => {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT));
    return draft?.rows?.length && Array.isArray(draft.options) ? draft : null;
  } catch {
    return null;
  }
};
const saveDraft = (form) => {
  const { images, cover, ...rest } = form;
  try {
    // New keys on the way back in: the old ones may be in use by then.
    localStorage.setItem(DRAFT, JSON.stringify({ ...rest, rows: rest.rows.map(({ images: _, ...row }) => row) }));
  } catch { /* storage is full or blocked: the form still works */ }
};
const fromDraft = (draft) => ({
  ...emptyForm(),
  ...draft,
  options: draft.options.map((o) => ({ ...o, id: `draft-${o.id}` })),
  rows: draft.rows.map((row) => ({
    ...row, key: `draft-${row.key}`, images: [], values: Object.fromEntries(Object.entries(row.values).map(([id, value]) => [`draft-${id}`, value])),
  })),
});

const Section = ({ title, hint, children }) => (
  <section className={`${panelClass} p-4 sm:p-5 space-y-4`}>
    <div>
      <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">{title}</h2>
      {hint && <p className={hintClass}>{hint}</p>}
    </div>
    {children}
  </section>
);

const CategoryField = ({ value, onChange, errors }) => {
  const { addNotification } = useApp();
  const [categories, setCategories] = useState([]);
  const [adding, setAdding] = useState(null); // the new category's name
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getCategories({ pageSize: 100 }).then((r) => setCategories(r.data.data.categories)).catch((err) => addNotification("error", messageOf(err)));
  }, []);
  const create = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { data } = await createCategory({ name: adding.trim(), isEnabled: true });
      setCategories((list) => [...list, { ...data.data, status: data.data.isEnabled }]); // named as in the list
      onChange(String(data.data.id));
      setAdding(null);
    } catch (err) {
      addNotification("error", messageOf(err));
    }
    setBusy(false);
  };
  const chosen = categories.find((c) => String(c.id) === value);
  const options = categories.filter((c) => !c.deletedAt || c === chosen).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div>
      <label htmlFor={adding === null ? "category" : "new-category"} className={labelClass}>Category</label>
      {adding === null ? (
        <div className="flex gap-2">
          <select {...errorProps("category", errors)} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
            <option value="">Choose a category</option>
            {options.map((c) => <option className="capitalize" key={c.id} value={c.id}>{c.name}{c.deletedAt ? " (deleted)" : c.status ? "" : " (hidden)"}</option>)}
          </select>
          <button type="button" onClick={() => setAdding("")} className={`${secondaryButton} shrink-0`}><Plus className="w-4 h-4" /> New</button>
        </div>
      ) : (
        <div className="flex gap-2">
          <input id="new-category" autoFocus value={adding} maxLength={200} placeholder="Name of the new category" onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => e.key === "Enter" && adding.trim().length >= 3 && create()} className={inputClass} />
          <button type="button" disabled={busy || adding.trim().length < 3} onClick={create} className={primaryButton}>Add</button>
          <button type="button" onClick={() => setAdding(null)} className={secondaryButton}>Cancel</button>
        </div>
      )}
      <FieldError id="category" text={errors.category} />
      {chosen && (!chosen.status || chosen.deletedAt) && <p className={hintClass}>Shoppers can't see this category, so they won't see this product either.</p>}
    </div>
  );
};

/** Adds a product (/new, /new?copy=5) or edits one (/5). */
export const ProductForm = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const copyId = params.get("copy");
  const navigate = useNavigate();
  const { state } = useLocation();
  const { addNotification } = useApp();
  const back = `${LIST}${state?.search ?? ""}`; // the list as it was left
  const isNew = !id;

  const [form, setForm] = useState(null);
  const [product, setProduct] = useState(null); // as saved
  const [names, setNames] = useState([]);
  const [hasOptions, setHasOptions] = useState(false);
  const [restored, setRestored] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(null); // upload progress, 0 to 100

  const open = (next) => {
    setForm(next);
    setHasOptions(next.options.length > 0);
    setDirty(false);
    setTried(false);
    setProblem("");
  };

  useEffect(() => {
    let current = true;
    productService.getOptionNames().then((r) => current && setNames(r.data.data)).catch(() => {}); // only suggestions
    setProduct(null);
    setRestored(false);
    const wanted = id || copyId;
    if (!wanted) {
      const draft = readDraft();
      setRestored(Boolean(draft));
      open(draft ? fromDraft(draft) : emptyForm());
    } else {
      setForm(null);
      productService.getProduct(wanted).then((r) => {
        if (!current) return;
        if (id) setProduct(r.data.data);
        open(formFrom(r.data.data, !id));
      }).catch((err) => current && setProblem(messageOf(err)));
    }
    return () => { current = false; };
  }, [id, copyId]);

  const change = (update) => {
    setForm((f) => (typeof update === "function" ? update(f) : { ...f, ...update }));
    setDirty(true);
  };

  useEffect(() => {
    if (!isNew || !dirty) return undefined;
    const timer = setTimeout(() => saveDraft(form), 500);
    return () => clearTimeout(timer);
  }, [form, dirty, isNew]);

  // Asks before unsaved changes are lost, also when another page is opened from the menu.
  useEffect(() => {
    if (!dirty) return undefined;
    const onClose = (e) => e.preventDefault();
    const onLink = (e) => {
      const link = e.target.closest?.("a[href]");
      if (!link || link.target === "_blank" || e.ctrlKey || e.metaKey || window.confirm(LEAVE)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("beforeunload", onClose);
    document.addEventListener("click", onLink, true);
    return () => {
      window.removeEventListener("beforeunload", onClose);
      document.removeEventListener("click", onLink, true);
    };
  }, [dirty]);

  // Free the previews of chosen photos.
  const latest = useRef(form);
  latest.current = form;
  const freePreviews = () => [latest.current, ...(latest.current?.rows ?? [])].flatMap((x) => x?.images ?? []).forEach((i) => i.file && URL.revokeObjectURL(i.url));
  useEffect(() => freePreviews, []);

  if (!form) {
    return (
      <div className="space-y-4 text-sm text-stone-600 dark:text-stone-300">
        <Link to={back} className="inline-flex items-center gap-1.5 font-semibold capitalize"><ArrowLeft className="w-4 h-4" /> All products</Link>
        <p role={problem ? "alert" : "status"}>{problem || "Loading…"}</p>
      </div>
    );
  }

  const errors = tried ? findErrors(form) : {};
  const single = !form.options.some((o) => o.values.length);
  const row = form.rows[0];
  const setFirst = (fields) => change((f) => ({ ...f, rows: [{ ...f.rows[0], ...fields }, ...f.rows.slice(1)] }));
  // Material and style are the same for every option, unless the saved ones differ.
  const shared = (field) => (form.rows.every((r) => r[field] === row[field]) ? row[field] : null);

  const toggleOptions = (on) => {
    if (on) {
      setHasOptions(true);
      if (!form.options.length) change((f) => ({ ...f, options: [newOption("Size")] }));
      return;
    }
    if (form.rows.length > 1 && !window.confirm(`Sell this as one product? Only the price and stock of the first option are kept, the other ${form.rows.length - 1} will be removed.`)) return;
    setHasOptions(false);
    change((f) => {
      const cleared = f.options.reduce((s, o) => removeOption(s, o.id), f);
      return { ...f, options: [], rows: cleared.rows.slice(0, 1) };
    });
  };

  const save = async (another) => {
    if (saving !== null) return;
    setTried(true);
    setProblem("");
    const found = Object.keys(findErrors(form));
    if (found.length) {
      setProblem(`Please check ${found.length === 1 ? "the field" : `the ${found.length} fields`} marked in red.`);
      setTimeout(() => document.querySelector("[aria-invalid=true]")?.focus());
      return;
    }
    const photos = [form, ...form.rows].flatMap((x) => x.images).filter((i) => i.file).length;
    if (photos > MAX_PHOTOS) {
      setProblem(`You can add up to ${MAX_PHOTOS} photos at a time. Remove ${photos - MAX_PHOTOS}, save, then add the rest.`);
      return;
    }
    const removed = removedRows(form, product);
    if (removed.length && !window.confirm(`Stop selling ${removed.map(variantName).join(", ")}? Past orders keep their details.`)) return;
    setSaving(0);
    try {
      const data = toFormData(form, product);
      await (product ? productService.updateProduct(product.id, data, setSaving) : productService.addProduct(data, setSaving));
      if (isNew) localStorage.removeItem(DRAFT);
      addNotification("success", `${form.title.trim()} has been saved.`);
      if (another) {
        freePreviews();
        setRestored(false);
        open({ ...emptyForm(), categoryId: form.categoryId });
        window.scrollTo(0, 0);
        document.getElementById("title")?.focus();
        if (copyId) navigate(`${LIST}/new`, { replace: true, state });
      } else {
        navigate(back);
      }
    } catch (err) {
      setProblem(messageOf(err));
    }
    setSaving(null);
  };

  const priceField = (field, label, props = {}) => {
    const fieldId = `${field}-${row.key}`;
    return (
      <div>
        <label htmlFor={fieldId} className={labelClass}>{label}</label>
        <input {...errorProps(fieldId, errors)} type="number" min="0" step="1" inputMode="numeric" value={row[field]} onChange={(e) => setFirst({ [field]: e.target.value })} className={`${inputClass} ${errors[fieldId] ? "border-red-500" : ""}`} {...props} />
        <FieldError id={fieldId} text={errors[fieldId]} />
      </div>
    );
  };
  const off = Number(row.price) > 0 && Number(row.salePrice) > 0 && Number(row.salePrice) < Number(row.price)
    ? Math.round((1 - row.salePrice / row.price) * 100) : 0;

  return (
    <form
      noValidate
      onSubmit={(e) => { e.preventDefault(); save(false); }}
      // Enter in a box shouldn't save a half-filled form.
      onKeyDown={(e) => e.key === "Enter" && e.target.tagName === "INPUT" && e.preventDefault()}
      className="max-w-4xl space-y-4"
    >
      <Link to={back} className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-700 dark:text-stone-300 capitalize"><ArrowLeft className="w-4 h-4" /> All products</Link>
      <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 break-words">{product ? product.title : copyId ? "Copy a product" : "Add a product"}</h1>
      {restored && (
        <p role="status" className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sm text-sky-900 dark:text-sky-200">
          This is what you were typing last time. Photos need to be added again.{" "}
          <button type="button" onClick={() => { localStorage.removeItem(DRAFT); setRestored(false); open(emptyForm()); }} className="font-semibold underline cursor-pointer">Start empty</button>
        </p>
      )}
      {product?.deletedAt && <p className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-sm text-amber-900 dark:text-amber-200">This product is deleted, so shoppers can't see it. Restore it from the list to sell it again.</p>}

      <Section title="Product">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="title" className={labelClass}>Name</label>
            <input {...errorProps("title", errors)} autoFocus={isNew} maxLength={200} value={form.title} onChange={(e) => change({ title: e.target.value })} placeholder="e.g. Cotton shirt" className={`${inputClass} ${errors.title ? "border-red-500" : ""}`} />
            <FieldError id="title" text={errors.title} />
          </div>
          <CategoryField value={form.categoryId} onChange={(categoryId) => change({ categoryId })} errors={errors} />
        </div>
        <div>
          <label htmlFor="description" className={labelClass}>Description (optional)</label>
          <textarea id="description" rows={4} maxLength={5000} value={form.description} onChange={(e) => change({ description: e.target.value })} placeholder="What is it, and why will people like it?" className={inputClass} />
        </div>
      </Section>

      <Section title="Photos" hint="Large photos are made smaller for you.">
        <PhotoPicker
          images={form.images}
          cover={form.cover}
          onCover={(cover) => change({ cover })}
          onAdd={(images) => change((f) => ({ ...f, images: [...f.images, ...images], cover: f.cover ?? images[0].key }))}
          onRemove={(image) => change((f) => {
            const images = f.images.filter((i) => i.key !== image.key);
            return { ...f, images, cover: f.cover === image.key ? images[0]?.key ?? null : f.cover };
          })}
        />
      </Section>

      <Section title="Price and stock">
        {single && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {priceField("price", "Price (₹)", { placeholder: "999" })}
              {priceField("salePrice", "Sale price (optional)", { placeholder: "None" })}
              {priceField("qty", "Stock", { placeholder: "10" })}
            </div>
            {off > 0 && <p className={hintClass}>Shoppers pay {rupees(row.salePrice)} instead of {rupees(row.price)}: {off}% off.</p>}
          </>
        )}
        <label className="flex items-center gap-2 text-sm text-stone-800 dark:text-stone-200 cursor-pointer w-fit">
          <input type="checkbox" checked={hasOptions} onChange={(e) => toggleOptions(e.target.checked)} className="w-4 h-4 accent-gold-600" />
          Comes in sizes, colours or other options
        </label>
        {hasOptions && <OptionsEditor {...{ form, change, names, errors }} />}
      </Section>

      <details open={errors.hsnCode ? true : undefined} className={`${panelClass} p-4 sm:p-5`}>
        <summary className="text-base font-semibold text-stone-900 dark:text-stone-100 cursor-pointer">More details (optional)</summary>
        <div className="grid sm:grid-cols-3 gap-4 mt-4">
          {[["material", "Material", "e.g. Cotton"], ["style", "Style", "e.g. Modern"]].map(([field, label, example]) => (
            <div key={field}>
              <label htmlFor={field} className={labelClass}>{label}</label>
              <input id={field} value={shared(field) ?? ""} maxLength={100} placeholder={shared(field) === null ? "Different for each option" : example} onChange={(e) => change((f) => ({ ...f, rows: f.rows.map((r) => ({ ...r, [field]: e.target.value })) }))} className={inputClass} />
            </div>
          ))}
          <div>
            <label htmlFor="hsnCode" className={labelClass}>HSN code</label>
            <input {...errorProps("hsnCode", errors)} inputMode="numeric" value={form.hsnCode} maxLength={8} placeholder="Same as its category" onChange={(e) => change({ hsnCode: e.target.value })} className={`${inputClass} ${errors.hsnCode ? "border-red-500" : ""}`} />
            <FieldError id="hsnCode" text={errors.hsnCode} />
          </div>
          <div>
            <label htmlFor="gstRate" className={labelClass}>GST rate</label>
            <select id="gstRate" value={form.gstRate} onChange={(e) => change({ gstRate: e.target.value })} className={inputClass}>
              <option value="">Same as its category</option>
              {GST_RATES.map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
            </select>
          </div>
          {single && (
            <div>
              <label htmlFor="sku" className={labelClass}>SKU (your product code)</label>
              <input id="sku" value={row.sku} maxLength={100} placeholder="Made automatically" onChange={(e) => setFirst({ sku: e.target.value })} className={inputClass} />
            </div>
          )}
        </div>
      </details>

      <div data-save-bar className="sticky bottom-0 z-10 -mx-1 px-1 py-3 bg-stone-50/95 dark:bg-stone-950/95 border-t border-stone-200 dark:border-stone-800 space-y-2">
        {problem && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{problem}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-stone-800 dark:text-stone-200 cursor-pointer mr-auto">
            <input type="checkbox" checked={form.isEnabled} disabled={Boolean(product?.deletedAt)} onChange={(e) => change({ isEnabled: e.target.checked })} className="w-4 h-4 accent-gold-600" />
            Show in store
          </label>
          {isNew && <button type="button" disabled={saving !== null} onClick={() => save(true)} className={secondaryButton}>Save and add another</button>}
          <button type="submit" disabled={saving !== null} className={primaryButton}>
            {saving !== null && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving === null ? "Save product" : saving > 0 && saving < 100 ? `Uploading ${saving}%` : "Saving…"}
          </button>
        </div>
      </div>
    </form>
  );
};
