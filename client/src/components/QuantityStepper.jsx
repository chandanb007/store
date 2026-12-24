import React from "react";
import { Minus, Plus } from "lucide-react";

const button = "w-10 h-10 flex items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 disabled:cursor-not-allowed";

export const QuantityStepper = ({ quantity, max = 99, onChange, label = "quantity" }) => (
  <div className="inline-flex items-center rounded-lg border border-stone-300 dark:border-stone-700 overflow-hidden">
    <button type="button" aria-label={`Decrease ${label}`} disabled={quantity <= 1} onClick={() => onChange(quantity - 1)} className={button}>
      <Minus className="w-4 h-4" />
    </button>
    <span aria-live="polite" className="w-9 text-center text-sm font-semibold tabular-nums text-stone-900 dark:text-stone-100">{quantity}</span>
    <button type="button" aria-label={`Increase ${label}`} disabled={quantity >= max} onClick={() => onChange(quantity + 1)} className={button}>
      <Plus className="w-4 h-4" />
    </button>
  </div>
);
