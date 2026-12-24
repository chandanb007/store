import React, { useMemo } from "react";

const optionValues = (variant) =>
  (variant.variantValues ?? [])
    .filter((v) => v.value)
    .map((v) => ({ type: v.value.variantType?.name ?? "Option", value: v.value.value }));
const valueOf = (variant, type) => optionValues(variant).find((v) => v.type === type)?.value;

// What shoppers see an option called: "Red / Large", or its code without choices.
export const optionLabel = (variant) => optionValues(variant).map((o) => o.value).join(" / ") || variant.sku;

// [{ type: "Size", values: ["M", "L"] }, ...], or null when the options don't
// form a clean set (missing or repeated combinations), to list them one by one.
const groupOptions = (variants) => {
  const types = [...new Set(variants.flatMap((v) => optionValues(v).map((o) => o.type)))];
  const combos = variants.map((v) => types.map((t) => valueOf(v, t)));
  const complete = types.length > 0 && combos.every((c) => c.every((x) => x != null));
  const unique = new Set(combos.map((c) => JSON.stringify(c))).size === variants.length;
  if (!complete || !unique) return null;
  return types.map((type) => ({ type, values: [...new Set(variants.map((v) => valueOf(v, type)))] }));
};

// The option to switch to when a value is picked: has that value, keeps as
// many of the other choices as possible, and is in stock if there's a choice.
const bestMatch = (variants, current, type, value) => {
  const score = (v) =>
    optionValues(v).filter((o) => o.type !== type && valueOf(current, o.type) === o.value).length * 2 + (v.qty > 0 ? 1 : 0);
  return variants.filter((v) => valueOf(v, type) === value).sort((a, b) => score(b) - score(a))[0];
};

const Choice = ({ selected, inStock, onClick, children }) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onClick}
    className={`min-h-11 px-4 py-2 rounded-lg border text-sm font-semibold transition-colors duration-200 ${
      selected
        ? "border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900"
        : "border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-stone-500"
    } ${inStock ? "" : "line-through opacity-60"}`}
  >
    {children}
    {!inStock && <span className="sr-only"> (out of stock)</span>}
  </button>
);

export const OptionPicker = ({ variants, variant, onChoose }) => {
  const groups = useMemo(() => groupOptions(variants), [variants]);

  if (groups) {
    return groups.map(({ type, values }) => (
      <div key={type} role="group" aria-label={type} className="space-y-2">
        <p className="text-sm text-stone-600 dark:text-stone-300">
          {type}: <span className="font-semibold text-stone-900 dark:text-stone-100">{valueOf(variant, type)}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {values.map((value) => {
            const selected = valueOf(variant, type) === value;
            const target = selected ? variant : bestMatch(variants, variant, type, value);
            return <Choice key={value} selected={selected} inStock={target.qty > 0} onClick={() => onChoose(target)}>{value}</Choice>;
          })}
        </div>
      </div>
    ));
  }
  if (variants.length < 2) return null;
  return (
    <div role="group" aria-label="Options" className="space-y-2">
      <p className="text-sm text-stone-600 dark:text-stone-300">Options</p>
      <div className="flex flex-wrap gap-2">
        {variants.map((v) => (
          <Choice key={v.id} selected={v.id === variant.id} inStock={v.qty > 0} onClick={() => onChoose(v)}>{optionLabel(v)}</Choice>
        ))}
      </div>
    </div>
  );
};
