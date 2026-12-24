import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { hintClass, inputClass, labelClass, secondaryButton } from "../notifications/styles.js";
import { PhotoPicker } from "./PhotoPicker.jsx";
import { addMissing, addValue, missing, newOption, removeOption, removeRow, removeValue, renameValue, rowName, same } from "./options.js";

const cell = `${inputClass} min-w-20 px-2`;
export const FieldError = ({ id, text }) => text ? <p id={`${id}-error`} className="mt-1 text-xs text-red-700 dark:text-red-400">{text}</p> : null;
export const errorProps = (id, errors) => ({ id, "aria-invalid": Boolean(errors[id]), "aria-describedby": errors[id] ? `${id}-error` : undefined });

const Value = ({ value, onRename, onRemove }) => {
  const [text, setText] = useState(null);
  const done = () => {
    onRename(text);
    setText(null);
  };
  return (
    <span className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full bg-stone-100 dark:bg-stone-800 text-sm text-stone-900 dark:text-stone-100">
      {text === null ? (
        <button type="button" onClick={() => setText(value)} title="Click to rename" className="cursor-text">{value}</button>
      ) : (
        <input
          autoFocus
          aria-label={`Rename ${value}`}
          value={text}
          size={Math.max(text.length, 3)}
          onChange={(e) => setText(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => {
            if (e.key === "Enter") done();
            if (e.key === "Escape") setText(null);
          }}
          className="bg-transparent outline-none border-b border-gold-500"
        />
      )}
      <button type="button" onClick={onRemove} aria-label={`Remove ${value}`} className="p-0.5 rounded-full text-stone-500 dark:text-stone-400 hover:bg-stone-300 dark:hover:bg-stone-700 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
    </span>
  );
};

const OptionBox = ({ option, form, change, names, errors }) => {
  const [text, setText] = useState("");
  const id = `option-${option.id}`;
  const add = (typed) => {
    setText("");
    change((f) => typed.split(",").reduce((state, value) => ({ ...state, ...addValue(state, option.id, value) }), f));
  };
  const known = names.find((n) => same(n.name, option.name))?.values ?? [];
  const suggestions = known.filter((v) => !option.values.some((x) => same(x, v))).slice(0, 12);
  return (
    <div className="p-3 rounded-xl border border-stone-200 dark:border-stone-800">
      <div className="grid sm:grid-cols-[10rem_1fr_auto] gap-3 items-start">
        <div>
          <label htmlFor={id} className={labelClass}>Option</label>
          <input
            {...errorProps(id, errors)}
            list="option-names"
            value={option.name}
            maxLength={50}
            placeholder="Size"
            onChange={(e) => change((f) => ({ ...f, options: f.options.map((o) => (o.id === option.id ? { ...o, name: e.target.value } : o)) }))}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`${id}-values`} className={labelClass}>Values</label>
          <div className="flex flex-wrap items-center gap-1.5">
            {option.values.map((value) => (
              <Value
                key={value}
                value={value}
                onRename={(to) => change((f) => ({ ...f, ...renameValue(f, option.id, value, to) }))}
                onRemove={() => change((f) => ({ ...f, ...removeValue(f, option.id, value) }))}
              />
            ))}
            <input
              id={`${id}-values`}
              value={text}
              maxLength={200}
              placeholder={option.values.length ? "Add another" : "Type S, M, L and press Enter"}
              onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value) : setText(e.target.value))}
              onBlur={() => text.trim() && add(text)}
              onKeyDown={(e) => e.key === "Enter" && add(text)}
              className={`${inputClass} flex-1 min-w-40 w-auto`}
            />
          </div>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mt-2 text-xs text-stone-600 dark:text-stone-300">
              Used before:
              {suggestions.map((value) => (
                <button key={value} type="button" onClick={() => add(value)} className="px-2 py-0.5 rounded-full border border-stone-300 dark:border-stone-700 hover:border-gold-500 cursor-pointer">+ {value}</button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => change((f) => ({ ...f, ...removeOption(f, option.id) }))}
          aria-label={`Remove option ${option.name}`}
          className="sm:mt-5 p-2 rounded-lg text-stone-500 dark:text-stone-400 hover:text-red-600 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer justify-self-start"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      <FieldError id={id} text={errors[id]} />
    </div>
  );
};

const NUMBERS = [["price", "Price (₹)"], ["salePrice", "Sale price"], ["qty", "Stock"]];

const FillAll = ({ change }) => {
  const [fill, setFill] = useState({ price: "", salePrice: "", qty: "" });
  const typed = Object.fromEntries(Object.entries(fill).filter(([, value]) => value !== ""));
  return (
    <div className="flex flex-wrap items-end gap-2 p-3 rounded-xl bg-stone-50 dark:bg-stone-950">
      <span className="text-xs font-semibold text-stone-700 dark:text-stone-300 w-full sm:w-auto sm:pb-2.5">Same for all:</span>
      {NUMBERS.map(([field, label]) => (
        <label key={field} className="text-xs text-stone-600 dark:text-stone-300 w-24">
          {label}
          <input type="number" min="0" inputMode="numeric" value={fill[field]} onChange={(e) => setFill({ ...fill, [field]: e.target.value })} className={`${inputClass} px-2`} />
        </label>
      ))}
      <button
        type="button"
        disabled={!Object.keys(typed).length}
        onClick={() => {
          change((f) => ({ ...f, rows: f.rows.map((row) => ({ ...row, ...typed })) }));
          setFill({ price: "", salePrice: "", qty: "" });
        }}
        className={secondaryButton}
      >
        Fill in
      </button>
    </div>
  );
};

/** Sizes, colours and so on, and a line with price and stock for each combination. */
export const OptionsEditor = ({ form, change, names, errors }) => {
  const absent = missing(form).length;
  const setRow = (key, fields) => change((f) => ({ ...f, rows: f.rows.map((row) => (row.key === key ? { ...row, ...(typeof fields === "function" ? fields(row) : fields) } : row)) }));
  const listed = form.options.some((o) => o.values.length);
  return (
    <div className="space-y-3">
      <datalist id="option-names">{[...new Set([...names.map((n) => n.name), "Size", "Color", "Pack"])].map((name) => <option key={name} value={name} />)}</datalist>
      {form.options.map((option) => <OptionBox key={option.id} {...{ option, form, change, names, errors }} />)}
      {form.options.length < 3 && (
        <button type="button" onClick={() => change((f) => ({ ...f, options: [...f.options, newOption()] }))} className={secondaryButton}>
          <Plus className="w-4 h-4" /> Add another option
        </button>
      )}

      {listed && (
        <>
          {form.rows.length > 1 && <FillAll change={change} />}
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-stone-600 dark:text-stone-300">
                <tr>
                  <th className="py-2 pr-3 font-semibold">{form.rows.length} to sell</th>
                  {NUMBERS.map(([field, label]) => <th key={field} className="py-2 pr-2 font-semibold">{label}</th>)}
                  <th className="py-2 pr-2 font-semibold">SKU</th>
                  <th className="py-2 pr-2 font-semibold">Photos</th>
                  <th><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody>
                {form.rows.map((row) => {
                  const name = rowName(row, form.options) || "This product";
                  return (
                    <tr key={row.key} className="border-t border-stone-200 dark:border-stone-800 align-top">
                      <th scope="row" className="py-3.5 pr-3 font-semibold text-stone-900 dark:text-stone-100 min-w-24">{name}</th>
                      {NUMBERS.map(([field, label]) => {
                        const id = `${field}-${row.key}`;
                        return (
                          <td key={field} className="py-2 pr-2 w-28">
                            <input {...errorProps(id, errors)} type="number" min="0" step="1" inputMode="numeric" aria-label={`${label} of ${name}`} placeholder={field === "salePrice" ? "None" : ""} value={row[field]} onChange={(e) => setRow(row.key, { [field]: e.target.value })} className={`${cell} ${errors[id] ? "border-red-500" : ""}`} />
                            <FieldError id={id} text={errors[id]} />
                          </td>
                        );
                      })}
                      <td className="py-2 pr-2"><input aria-label={`SKU of ${name}`} maxLength={100} placeholder="Automatic" value={row.sku} onChange={(e) => setRow(row.key, { sku: e.target.value })} className={`${cell} min-w-32`} /></td>
                      <td className="py-2 pr-2 min-w-28">
                        <PhotoPicker
                          small
                          label={`Add photos of ${name}`}
                          images={row.images}
                          onAdd={(images) => setRow(row.key, (r) => ({ images: [...r.images, ...images] }))}
                          onRemove={(image) => setRow(row.key, (r) => ({ images: r.images.filter((i) => i.key !== image.key) }))}
                        />
                      </td>
                      <td className="py-2">
                        {form.rows.length > 1 && (
                          <button type="button" onClick={() => change((f) => ({ ...f, ...removeRow(f, row.key) }))} aria-label={`Remove ${name}`} className="p-2 rounded-lg text-stone-500 dark:text-stone-400 hover:text-red-600 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {absent > 0 && (
            <p className={hintClass}>
              {absent} combination{absent === 1 ? " isn't" : "s aren't"} on sale.{" "}
              <button type="button" onClick={() => change((f) => ({ ...f, ...addMissing(f) }))} className="font-semibold underline cursor-pointer">Add {absent === 1 ? "it" : "them"}</button>
            </p>
          )}
        </>
      )}
    </div>
  );
};
