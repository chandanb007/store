import { useState } from "react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as productService from "../../../services/productService.js";
import { inputClass, primaryButton, secondaryButton } from "../notifications/styles.js";
import { variantName } from "./productData.js";

const start = (v) => ({ price: String(v.price), discountedPrice: v.discountedPrice == null ? "" : String(v.discountedPrice), qty: String(v.qty) });

/** Price and stock of each option, changed without opening the product. */
export const QuickEdit = ({ product, onSaved, onClose }) => {
  const { addNotification } = useApp();
  const [rows, setRows] = useState(() => Object.fromEntries(product.variants.map((v) => [v.id, start(v)])));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const changed = product.variants.filter((v) => JSON.stringify(start(v)) !== JSON.stringify(rows[v.id]));
  const save = async (e) => {
    e.preventDefault();
    if (!changed.length) return onClose();
    if (changed.some((v) => rows[v.id].qty.trim() === "" || rows[v.id].price.trim() === "")) return setProblem("Fill in every price and stock number.");
    setBusy(true);
    try {
      const { data } = await productService.quickUpdate(product.id, {
        variants: changed.map((v) => ({ id: v.id, ...rows[v.id], qtyWas: v.qty })),
      });
      addNotification("success", `${product.title} has been updated.`);
      onSaved(data.data);
    } catch (err) {
      setProblem(err.response?.data?.message || "Something went wrong. Please try again.");
      setBusy(false);
    }
    return undefined;
  };

  return (
    <form onSubmit={save} noValidate onKeyDown={(e) => e.key === "Escape" && onClose()} className="p-4 space-y-3 bg-stone-50 dark:bg-stone-950">
      <div className="relative overflow-x-auto">
        <table className="text-sm text-left">
          <thead className="text-xs text-stone-600 dark:text-stone-300">
            <tr>{["Option", "Price (₹)", "Sale price", "Stock"].map((h) => <th key={h} className="pr-3 pb-1 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {product.variants.map((v, index) => (
              <tr key={v.id}>
                <th scope="row" className="pr-3 py-1 font-semibold text-stone-900 dark:text-stone-100">{variantName(v)}</th>
                {[["price", "Price"], ["discountedPrice", "Sale price"], ["qty", "Stock"]].map(([field, label]) => (
                  <td key={field} className="pr-3 py-1 w-28">
                    <input
                      type="number" min="0" step="1" inputMode="numeric"
                      autoFocus={index === 0 && field === "price"}
                      aria-label={`${label} of ${variantName(v)}`}
                      placeholder={field === "discountedPrice" ? "None" : ""}
                      value={rows[v.id][field]}
                      onChange={(e) => setRows({ ...rows, [v.id]: { ...rows[v.id], [field]: e.target.value } })}
                      className={`${inputClass} px-2 min-w-20`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {problem && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{problem}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={primaryButton}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" onClick={onClose} className={secondaryButton}>Cancel</button>
      </div>
    </form>
  );
};
