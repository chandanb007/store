import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArchiveRestore, Box, Copy, ExternalLink, ImageOff, Pencil, Plus, Search, Tags, Trash2, Upload } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import { getCategories } from "../../../services/categoryService.js";
import * as productService from "../../../services/productService.js";
import { photo } from "../../../utils/photo.js";
import Pagination from "../../common/Pagination.jsx";
import { inputClass, panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";
import { QuickEdit } from "./QuickEdit.jsx";
import { rupees } from "./productData.js";

const PAGE_SIZE = 20;
const LOW_STOCK = 5;
const FILTERS = ["search", "category", "status", "stock", "sort", "minPrice", "maxPrice", "page"];
const iconButton = "p-2 rounded-lg text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer";
const messageOf = (err) => err.response?.data?.message || "Something went wrong. Please try again.";
const range = (numbers) => {
  if (!numbers.length) return "No price";
  const [low, high] = [Math.min(...numbers), Math.max(...numbers)];
  return low === high ? rupees(low) : `${rupees(low)} – ${rupees(high)}`;
};

const Stock = ({ variants }) => {
  const total = variants.reduce((sum, v) => sum + v.qty, 0);
  const out = variants.filter((v) => v.qty <= 0).length;
  const low = variants.filter((v) => v.qty > 0 && v.qty <= LOW_STOCK).length;
  const note = total === 0 ? "Out of stock" : out ? `${out} of ${variants.length} options out` : low ? (variants.length > 1 ? `${low} running low` : "Running low") : "";
  return (
    <>
      <span className="font-semibold text-stone-900 dark:text-stone-100">{total.toLocaleString("en-IN")}</span>
      {note && <span className={`block text-xs font-semibold ${total === 0 || out ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400"}`}>{note}</span>}
    </>
  );
};

/** The inventory list. Search, filters and page are in the address, so Back returns to the same place. */
export const Products = () => {
  const { addNotification } = useApp();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [categories, setCategories] = useState([]);
  const [text, setText] = useState(params.get("search") ?? "");
  const [picked, setPicked] = useState([]);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const query = params.toString();
  const get = (name) => params.get(name) ?? "";
  const state = { search: query ? `?${query}` : "" };

  const setFilter = useCallback((changes) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [name, value] of Object.entries({ page: "", ...changes })) value ? next.set(name, value) : next.delete(name);
      return next;
    }, { replace: true });
  }, [setParams]);

  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = (request.current += 1); // a slow older answer must not replace a newer one
    const asked = new URLSearchParams(query);
    const filters = Object.fromEntries(FILTERS.filter((f) => asked.get(f)).map((f) => [f, asked.get(f)]));
    try {
      const response = await productService.getProducts({ ...filters, pageSize: PAGE_SIZE });
      if (mine !== request.current) return;
      const next = response.data.data;
      // The last product of the last page was deleted: show the page before it.
      if (!next.products.length && next.pagination.page > 1 && next.pagination.totalPages > 0) return setFilter({ page: String(next.pagination.totalPages) });
      setData(next);
      setError("");
    } catch (err) {
      if (mine === request.current) setError(messageOf(err));
    }
    return undefined;
  }, [query, setFilter]);

  useEffect(() => {
    setPicked([]);
    setEditing(null);
    load();
  }, [load]);
  useEffect(() => {
    getCategories({ pageSize: 100 }).then((r) => setCategories(r.data.data.categories)).catch(() => {});
  }, []);
  // Search a moment after typing stops.
  useEffect(() => {
    if (text.trim() === get("search")) return undefined;
    const timer = setTimeout(() => setFilter({ search: text.trim() }), 350);
    return () => clearTimeout(timer);
  }, [text]);

  // The menu link or Clear emptied the search.
  const searched = get("search");
  useEffect(() => {
    if (!searched) setText("");
  }, [searched]);

  const act = async (work, message) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      addNotification("success", message);
      setPicked([]);
      await load();
    } catch (err) {
      addNotification("error", messageOf(err));
    }
    setBusy(false);
  };
  const replace = (product) => setData((d) => ({ ...d, products: d.products.map((p) => (p.id === product.id ? product : p)) }));
  const toggleShown = async (product) => {
    try {
      replace((await productService.quickUpdate(product.id, { isEnabled: !product.isEnabled })).data.data);
    } catch (err) {
      addNotification("error", messageOf(err));
    }
  };
  const remove = (product) =>
    window.confirm(`Delete "${product.title}"? It will no longer be in the store. You can restore it from the Deleted list.`) &&
    act(() => productService.deleteProduct(product.id), `${product.title} has been deleted.`);
  const bulk = (action, done) => {
    const count = `${picked.length} product${picked.length === 1 ? "" : "s"}`;
    if (action === "delete" && !window.confirm(`Delete ${count}? You can restore them from the Deleted list.`)) return;
    act(() => productService.bulkUpdate(picked, action), `${count} ${done}.`);
  };

  const products = data?.products ?? [];
  const deletedList = get("status") === "deleted";
  const filtered = FILTERS.some((f) => f !== "page" && f !== "sort" && get(f));
  const clear = () => {
    setText("");
    setParams({}, { replace: true });
  };
  const select = (name, label, options) => (
    <select aria-label={label} value={get(name)} onChange={(e) => setFilter({ [name]: e.target.value })} className={`${inputClass} sm:w-auto sm:max-w-48`}>
      {options.map(([value, text_]) => <option className="capitalize" key={value} value={value}>{text_}</option>)}
    </select>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2"><Box className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Products</h1>
          <p className="text-sm text-stone-600 dark:text-stone-300">Add products, change prices and keep stock up to date.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/admin/products/import" className={secondaryButton}><Upload className="w-4 h-4" /> Import many</Link>
          <Link to="/admin/products/new" state={state} className={primaryButton}><Plus className="w-4 h-4" /> Add product</Link>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
        <div className="relative col-span-2 flex-1 min-w-56">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 dark:text-stone-400" />
          <input type="search" aria-label="Search products" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by name, description or SKU" className={`${inputClass} pl-9`} />
        </div>
        {select("category", "Category", [["", "All categories"], ...categories.filter((c) => !c.deletedAt).map((c) => [String(c.id), c.name])])}
        {select("status", "Status", [["", "Shown and hidden"], ["active", "Shown in store"], ["inactive", "Hidden"], ["deleted", "Deleted"]])}
        {select("stock", "Stock", [["", "Any stock"], ["low", "Running low"], ["out", "Out of stock"]])}
        {select("sort", "Sort by", [["", "Newest first"], ["oldest", "Oldest first"], ["name_asc", "Name A to Z"], ["name_desc", "Name Z to A"]])}
        {[["minPrice", "Min ₹"], ["maxPrice", "Max ₹"]].map(([name, label]) => (
          <div key={`${name}-${get(name)}`} className="w-24">
          <input
            type="number" min="0" aria-label={name === "minPrice" ? "Lowest price" : "Highest price"} placeholder={label} defaultValue={get(name)}
            onBlur={(e) => e.target.value !== get(name) && setFilter({ [name]: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
            className={inputClass}
          />
          </div>
        ))}
        {filtered && <button type="button" onClick={clear} className="px-2 text-sm font-semibold text-stone-700 dark:text-stone-300 underline cursor-pointer">Clear</button>}
      </div>

      {picked.length > 0 && (
        <div className={`${panelClass} flex flex-wrap items-center gap-2 p-3 text-sm`}>
          <span className="font-semibold text-stone-900 dark:text-stone-100 mr-2">{picked.length} selected</span>
          <button type="button" disabled={busy} onClick={() => bulk("show", "now shown in the store")} className={secondaryButton}>Show in store</button>
          <button type="button" disabled={busy} onClick={() => bulk("hide", "hidden")} className={secondaryButton}>Hide</button>
          <button type="button" disabled={busy} onClick={() => bulk("delete", "deleted")} className={`${secondaryButton} text-red-700 dark:text-red-400`}>Delete</button>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error} <button type="button" onClick={load} className="font-semibold underline cursor-pointer">Try again</button></p>}
      {!data && !error && <p role="status" className="text-sm text-stone-600 dark:text-stone-300">Loading…</p>}
      {data && products.length === 0 && (
        <div className={`${panelClass} p-10 text-center text-sm text-stone-600 dark:text-stone-300`}>
          {filtered ? "No products match." : "No products yet. Add your first one."}
        </div>
      )}
      {products.length > 0 && (
        <div className={`${panelClass} overflow-x-auto`}>
          <table className="w-full text-sm text-left text-stone-700 dark:text-stone-300">
            <thead className="text-xs text-stone-600 dark:text-stone-300 border-b border-stone-200 dark:border-stone-800">
              <tr>
                {!deletedList && (
                  <th className="pl-4 py-3 w-8">
                    <input type="checkbox" aria-label="Select all on this page" checked={picked.length === products.length} onChange={(e) => setPicked(e.target.checked ? products.map((p) => p.id) : [])} className="w-4 h-4 accent-gold-600" />
                  </th>
                )}
                <th className="px-4 py-3 font-semibold">Product</th>
                <th className="px-4 py-3 font-semibold hidden sm:table-cell">Shoppers pay</th>
                <th className="px-4 py-3 font-semibold">Stock</th>
                {!deletedList && <th className="px-4 py-3 font-semibold hidden sm:table-cell">In store</th>}
                <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <Fragment key={p.id}>
                  <tr className="border-t border-stone-100 dark:border-stone-800">
                    {!deletedList && (
                      <td className="pl-4"><input type="checkbox" aria-label={`Select ${p.title}`} checked={picked.includes(p.id)} onChange={(e) => setPicked((ids) => (e.target.checked ? [...ids, p.id] : ids.filter((x) => x !== p.id)))} className="w-4 h-4 accent-gold-600" /></td>
                    )}
                    <td className="px-3 sm:px-4 py-2.5 min-w-44">
                      <Link to={`/admin/products/${p.id}`} state={state} className="flex items-center gap-3 group">
                        <span className="w-11 h-11 shrink-0 rounded-lg overflow-hidden bg-stone-100 dark:bg-stone-800 flex items-center justify-center">
                          {p.image ? <img src={photo(p.image, 240)} alt="" loading="lazy" className="w-full h-full object-cover" /> : <ImageOff className="w-4 h-4 text-stone-500 dark:text-stone-400" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-semibold text-stone-900 dark:text-stone-100 group-hover:underline line-clamp-2 break-words">{p.title}</span>
                          <span className="block text-xs text-stone-600 dark:text-stone-400 capitalize">
                            {p.category?.name}{p.variants.length > 1 ? ` · ${p.variants.length} options` : ""}
                            {!p.isEnabled && !p.deletedAt && <span className="sm:hidden"> · Hidden</span>}
                          </span>
                          <span className="block text-xs sm:hidden">{range(p.variants.map((v) => v.discountedPrice ?? v.price))}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 whitespace-nowrap hidden sm:table-cell">{range(p.variants.map((v) => v.discountedPrice ?? v.price))}</td>
                    <td className="px-2 sm:px-4 sm:whitespace-nowrap"><Stock variants={p.variants} /></td>
                    {!deletedList && (
                      <td className="px-4 hidden sm:table-cell">
                        <button type="button" role="switch" aria-checked={p.isEnabled} aria-label={`Show ${p.title} in store`} onClick={() => toggleShown(p)} className={`relative w-10 h-6 rounded-full cursor-pointer transition-colors ${p.isEnabled ? "bg-emerald-600" : "bg-stone-400 dark:bg-stone-600"}`}>
                          <span className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${p.isEnabled ? "translate-x-4" : ""}`} />
                        </button>
                      </td>
                    )}
                    <td className="pr-2 sm:px-3">
                      <div className="flex justify-end">
                        {deletedList ? (
                          <button type="button" disabled={busy} onClick={() => act(() => productService.restoreProduct(p.id), `${p.title} is back in the store.`)} className={secondaryButton}><ArchiveRestore className="w-4 h-4" /> Restore</button>
                        ) : (
                          <>
                            <button type="button" onClick={() => setEditing(editing === p.id ? null : p.id)} aria-expanded={editing === p.id} aria-label={`Change price and stock of ${p.title}`} title="Price and stock" className={iconButton}><Tags className="w-4 h-4" /></button>
                            <Link to={`/admin/products/${p.id}`} state={state} aria-label={`Edit ${p.title}`} title="Edit" className={`${iconButton} hidden sm:block`}><Pencil className="w-4 h-4" /></Link>
                            <Link to={`/admin/products/new?copy=${p.id}`} state={state} aria-label={`Copy ${p.title}`} title="Copy as a new product" className={`${iconButton} hidden sm:block`}><Copy className="w-4 h-4" /></Link>
                            {p.isEnabled && <a href={`/product/${encodeURIComponent(p.slug)}`} target="_blank" rel="noreferrer" aria-label={`See ${p.title} in the store`} title="See in store" className={`${iconButton} hidden sm:block`}><ExternalLink className="w-4 h-4" /></a>}
                            <button type="button" onClick={() => remove(p)} aria-label={`Delete ${p.title}`} title="Delete" className={`${iconButton} hidden sm:block hover:text-red-600`}><Trash2 className="w-4 h-4" /></button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                  {editing === p.id && (
                    <tr><td colSpan={6} className="p-0">
                      <QuickEdit product={p} onClose={() => setEditing(null)} onSaved={(saved) => { replace(saved); setEditing(null); }} />
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {products.length > 0 && (
        <Pagination currentPage={data.pagination.page} totalPages={data.pagination.totalPages} totalItems={data.pagination.total} pageSize={data.pagination.pageSize} onPageChange={(page) => setFilter({ page: String(page) })} />
      )}
    </div>
  );
};
