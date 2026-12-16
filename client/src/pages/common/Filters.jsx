
import { useState } from "react";
import { SlidersHorizontal, ChevronDown, RotateCcw } from "lucide-react";

const Filters = ({
    filters = [],
    values = {},
    onChange,
    onApply,
    onClear,
}) => {
    // Open by default
    const [isOpen, setIsOpen] = useState(true);

    const handleChange = (name, value) => {
        onChange?.(name, value);
    };

    const renderFilter = (filter) => {
        const commonClasses =
            "w-full h-8 px-2.5 rounded-md border border-stone-200 " +
            "dark:border-stone-700 bg-white dark:bg-stone-950 " +
            "text-stone-700 dark:text-stone-200 text-xs " +
            "placeholder:text-stone-400 outline-none " +
            "focus:ring-2 focus:ring-gold-500/20 " +
            "focus:border-gold-500 transition";

        const value = values[filter.name] ?? "";

        switch (filter.type) {
            case "select":
                return (
                    <select
                        id={filter.name}
                        name={filter.name}
                        value={value}
                        onChange={(e) =>
                            handleChange(filter.name, e.target.value)
                        }
                        className={commonClasses}
                    >
                        <option value="">
                            {filter.allLabel || `All ${ filter.label } `}
                        </option>

                        {filter.options?.map((option) => {
                            const optionValue =
                                option?.value ?? option?.id;

                            const optionLabel =
                                option?.label ?? option?.name;

                            return (
                                <option
                                    key={optionValue}
                                    value={optionValue}
                                >
                                    {optionLabel}
                                </option>
                            );
                        })}
                    </select>
                );

            case "text":
                return (
                    <input
                        type="text"
                        id={filter.name}
                        name={filter.name}
                        value={value}
                        placeholder={
                            filter.placeholder ||
                            `Search ${ filter.label.toLowerCase() }...`
                        }
                        onChange={(e) =>
                            handleChange(filter.name, e.target.value)
                        }
                        className={commonClasses}
                    />
                );

            case "number":
                return (
                    <input
                        type="number"
                        id={filter.name}
                        name={filter.name}
                        value={value}
                        min={filter.min}
                        max={filter.max}
                        placeholder={
                            filter.placeholder ||
                            `${ filter.label }...`
                        }
                        onChange={(e) =>
                            handleChange(filter.name, e.target.value)
                        }
                        className={commonClasses}
                    />
                );

            case "date":
                return (
                    <input
                        type="date"
                        id={filter.name}
                        name={filter.name}
                        value={value}
                        onChange={(e) =>
                            handleChange(filter.name, e.target.value)
                        }
                        className={commonClasses}
                    />
                );

            default:
                return null;
        }
    };

    return (
        <div
            className="
                w-full
                bg-white dark:bg-stone-900
                border border-stone-200/70 dark:border-stone-800
                rounded-xl
                shadow-sm
                overflow-hidden
            "
        >
            {/* =====================================================
                HEADER
            ====================================================== */}
            <div
                className="
                    flex items-center justify-between
                    px-4 py-3
                    border-b border-stone-100 dark:border-stone-800
                "
            >
                <div className="flex items-center gap-2.5 min-w-0">
                    <div
                        className="
                            w-7 h-7
                            rounded-md
                            bg-gold-50 dark:bg-gold-900/30
                            flex items-center justify-center
                            flex-shrink-0
                        "
                    >
                        <SlidersHorizontal
                            className="w-3.5 h-3.5 text-gold-600"
                        />
                    </div>

                    <div className="min-w-0">
                        <h3
                            className="
                                text-sm font-semibold
                                text-stone-800 dark:text-stone-100
                            "
                        >
                            Filters
                        </h3>

                        <p
                            className="
                                hidden sm:block
                                text-[10px]
                                text-stone-400 dark:text-stone-500
                                truncate
                            "
                        >
                            Refine your results
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-1.5">
                    {/* Clear */}
                    {isOpen && (
                        <button
                            type="button"
                            onClick={onClear}
                            className="
                                inline-flex items-center gap-1
                                px-2 py-1.5
                                rounded-md
                                text-[10px] font-medium
                                text-stone-500
                                dark:text-stone-400
                                hover:text-red-500
                                hover:bg-red-50
                                dark:hover:bg-red-950/20
                                transition
                            "
                        >
                            <RotateCcw className="w-3 h-3" />
                            Clear
                        </button>
                    )}

                    {/* Toggle */}
                    <button
                        type="button"
                        onClick={() => setIsOpen((prev) => !prev)}
                        aria-expanded={isOpen}
                        aria-label={
                            isOpen
                                ? "Collapse filters"
                                : "Expand filters"
                        }
                        className="
                            w-7 h-7
                            flex items-center justify-center
                            rounded-md
                            text-stone-500 dark:text-stone-400
                            hover:bg-stone-100
                            dark:hover:bg-stone-800
                            transition
                        "
                    >
                        <ChevronDown
                            className={`
w - 4 h - 4
transition - transform duration - 200
                                ${ isOpen ? "rotate-180" : "" }
`}
                        />
                    </button>
                </div>
            </div>

            {/* =====================================================
                FILTER CONTENT
            ====================================================== */}
            {isOpen && (
                <div className="p-4">

                    <div
                        className="
                            grid
                            grid-cols-1
                            sm:grid-cols-2
                            lg:grid-cols-3
                            xl:grid-cols-4
                            2xl:grid-cols-5
                            gap-x-3
                            gap-y-3
                        "
                    >
                        {filters.map((filter) => (
                            <div
                                key={filter.name}
                                className={filter.width || "min-w-0"}
                            >
                                <label
                                    htmlFor={filter.name}
                                    className="
                                        block
                                        mb-1
                                        text-[10px]
                                        font-semibold
                                        uppercase
                                        tracking-wide
                                        text-stone-500
                                        dark:text-stone-400
                                    "
                                >
                                    {filter.label}
                                </label>

                                {renderFilter(filter)}
                            </div>
                        ))}
                    </div>

                    {/* =================================================
                        ACTION BAR
                    ================================================== */}
                    <div
                        className="
                            flex flex-col sm:flex-row
                            items-stretch sm:items-center
                            justify-end
                            gap-2
                            mt-4 pt-3
                            border-t
                            border-stone-100
                            dark:border-stone-800
                        "
                    >
                        <button
                            type="button"
                            onClick={onClear}
                            className="
                                h-8
                                px-3
                                rounded-md
                                border border-stone-200
                                dark:border-stone-700
                                text-[11px]
                                font-medium
                                text-stone-600
                                dark:text-stone-300
                                hover:bg-stone-50
                                dark:hover:bg-stone-800
                                transition
                            "
                        >
                            Clear All
                        </button>

                        <button
                            type="button"
                            onClick={onApply}
                            className="
                                h-8
                                px-4
                                rounded-md
                                bg-gold-600
                                hover:bg-gold-700
                                text-white
                                text-[11px]
                                font-semibold
                                transition
                                shadow-sm
                                hover:shadow
                            "
                        >
                            Apply Filters
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Filters;
