import React, { useId, useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { inputClass, labelClass, panelClass, primaryButton, secondaryButton } from "../admin/notifications/styles.js";

const Field = ({ filter, id, value, onChange }) => {
    const props = { id, name: filter.name, value, onChange: (e) => onChange?.(filter.name, e.target.value), className: inputClass };
    if (filter.type === "select") {
        return (
            <select {...props}>
                <option value="">{filter.allLabel || `Any ${filter.label.toLowerCase()}`}</option>
                {filter.options?.map((option) => {
                    const key = option?.value ?? option?.id;
                    return <option key={key} value={key}>{option?.label ?? option?.name}</option>;
                })}
            </select>
        );
    }
    return <input {...props} type={filter.type} min={filter.min} max={filter.max} placeholder={filter.placeholder} />;
};

// A list's filters. Closed until needed, and open when some are already set.
const Filters = ({ filters = [], values = {}, onChange, onApply, onClear }) => {
    const id = useId();
    const used = filters.filter(({ name }) => (values[name] ?? "") !== "").length;
    const [open, setOpen] = useState(used > 0);

    return (
        <section aria-label="Filters" className={panelClass}>
            <button
                type="button"
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                aria-controls={id}
                className="w-full flex items-center gap-2 px-4 py-3 text-sm font-semibold text-stone-800 dark:text-stone-100"
            >
                <SlidersHorizontal className="w-4 h-4 text-stone-500 dark:text-stone-400" />
                Filters
                {used > 0 && <span className="px-2 py-0.5 rounded-full bg-gold-200 text-xs text-stone-900">{used} in use</span>}
                <ChevronDown className={`ml-auto w-4 h-4 text-stone-500 dark:text-stone-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
            </button>

            {open && (
                <form id={id} onSubmit={(e) => { e.preventDefault(); onApply?.(); }} className="p-4 border-t border-stone-200 dark:border-stone-800 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                        {filters.map((filter) => (
                            <div key={filter.name} className={filter.width || "min-w-0"}>
                                <label htmlFor={`${id}-${filter.name}`} className={labelClass}>{filter.label}</label>
                                <Field filter={filter} id={`${id}-${filter.name}`} value={values[filter.name] ?? ""} onChange={onChange} />
                            </div>
                        ))}
                    </div>
                    <div className="flex justify-end gap-2">
                        <button type="button" onClick={onClear} className={secondaryButton}>Clear</button>
                        <button type="submit" className={primaryButton}>Apply</button>
                    </div>
                </form>
            )}
        </section>
    );
};

export default Filters;
