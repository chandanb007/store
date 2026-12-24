import React from "react";

export const rupees = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;

// A price with, when reduced, the old price and the saving next to it.
export const Price = ({ price, was, from = false, className = "text-base" }) => {
  const saving = was > price ? Math.round((1 - price / was) * 100) : 0;
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 tabular-nums ${className}`}>
      <span className="font-bold text-stone-900 dark:text-white">
        {from && <span className="text-[0.8em] font-medium text-stone-600 dark:text-stone-300">From </span>}
        {rupees(price)}
      </span>
      {was > price && <s className="text-[0.8em] text-stone-500 dark:text-stone-400"><span className="sr-only">Was </span>{rupees(was)}</s>}
      {saving > 0 && <span className="text-[0.8em] font-semibold text-emerald-700 dark:text-emerald-400">{saving}% off</span>}
    </p>
  );
};
