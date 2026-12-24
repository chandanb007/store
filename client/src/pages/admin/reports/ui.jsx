import { useMemo,useState } from "react";
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
} from "recharts";
import {
    ArrowDownRight,
    ArrowUpRight,
    Download,
    ChevronDown,
    ChevronUp,
    CheckCircle2,
    AlertTriangle,
    XCircle,
    Minus,
    Table2,
    BarChart3,
} from "lucide-react";

/* --------------------------------------------------------------------------
| Chart colours: categorical slots 1-2 of the validated reference palette,
| stepped separately for light and dark (validated: CVD ΔE 26.6 / 33.3).
| Orange is under 3:1 on white, so every chart has a legend and a table view.
|-------------------------------------------------------------------------- */

export const VizStyle = () => (
    <style>{`
        .viz-root {
            --series-1: #257de0;
            --series-2: #f47230;
            --surface: #ffffff;
            --grid: #ececec;
            --axis: #8a8a8a;
            --status-good: #0aac23;
            --status-warning: #fbb315;
            --status-critical: #dc3c3d;
        }
        /* Same rule as the page's dark: classes: the theme toggle. */
        .dark .viz-root {
            --series-1: #338ced;
            --series-2: #e76624;
            --surface: #1c1917;
            --grid: #2c2c2c;
            --axis: #8f8f8f;
        }
        @media print {
            aside, header, .no-print { display: none !important; }
            .viz-root { break-inside: avoid; }
        }
    `}</style>
);

/* -------------------------------------------------------------- Formatters */

export const money = (value) =>
    value === null || value === undefined
        ? "-"
        : `₹${Number(value).toLocaleString("en-IN",{ maximumFractionDigits: 0 })}`;

// ₹12.4L, ₹1.2Cr, for axes and tight spots
export const moneyShort = (value) => {
    const n = Number(value || 0);
    if (Math.abs(n) >= 1e7) return `₹${(n / 1e7).toFixed(1)}Cr`;
    if (Math.abs(n) >= 1e5) return `₹${(n / 1e5).toFixed(1)}L`;
    if (Math.abs(n) >= 1e3) return `₹${(n / 1e3).toFixed(1)}k`;
    return `₹${n}`;
};

export const num = (value) =>
    value === null || value === undefined ? "-" : Number(value).toLocaleString("en-IN");

export const pct = (value) => (value === null || value === undefined ? "-" : `${value}%`);

export const dateLabel = (value,granularity = "day") => {
    if (!value) return "-";
    if (granularity === "hour") return `${String(value).slice(11,13)}:00`;
    const [y,m,d] = String(value).slice(0,10).split("-").map(Number);
    const date = new Date(y,m - 1,d);
    if (granularity === "month") return date.toLocaleDateString("en-IN",{ month: "short",year: "2-digit" });
    return date.toLocaleDateString("en-IN",{ day: "numeric",month: "short" });
};

export const periodLabel = (value,granularity) => {
    if (granularity === "hour") {
        const hour = Number(String(value).slice(11,13));
        return `${String(hour).padStart(2,"0")}:00 – ${String((hour + 1) % 24).padStart(2,"0")}:00`;
    }
    if (granularity === "week") return `Week of ${dateLabel(value)}`;
    if (granularity === "month") {
        const [y,m] = value.split("-").map(Number);
        return new Date(y,m - 1,1).toLocaleDateString("en-IN",{ month: "long",year: "numeric" });
    }
    const [y,m,d] = value.split("-").map(Number);
    return new Date(y,m - 1,d).toLocaleDateString("en-IN",{ weekday: "short",day: "numeric",month: "short",year: "numeric" });
};

export const dateTime = (value) =>
    value
        ? new Date(value).toLocaleString("en-IN",{ day: "2-digit",month: "short",year: "numeric",hour: "2-digit",minute: "2-digit" })
        : "-";

export const hoursLabel = (hours) => {
    if (hours === null || hours === undefined) return "-";
    if (hours < 48) return `${hours} h`;
    return `${Math.round(hours / 24)} days`;
};

/* -------------------------------------------------------------- Layout bits */

export const Section = ({ title,description,actions,children }) => (
    <section className="viz-root rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
            <div>
                <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">{title}</h3>
                {description && <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">{description}</p>}
            </div>
            {actions && <div className="flex items-center gap-2 no-print">{actions}</div>}
        </div>
        <div className="p-5 pt-3">{children}</div>
    </section>
);

// Change vs the previous period. `goodWhenUp` false for things like cancellations.
export const Delta = ({ change,goodWhenUp = true }) => {
    if (change === null || change === undefined) {
        return <span className="text-xs text-stone-500 dark:text-stone-400">no earlier data</span>;
    }
    if (change === 0) {
        return (
            <span className="inline-flex items-center gap-0.5 text-xs text-stone-500 dark:text-stone-400">
                <Minus className="w-3 h-3" /> no change
            </span>
        );
    }
    const up = change > 0;
    const good = up === goodWhenUp;
    const Icon = up ? ArrowUpRight : ArrowDownRight;
    return (
        <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${good ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
            <Icon className="w-3 h-3" />
            {Math.abs(change)}%
            <span className="font-normal text-stone-500 dark:text-stone-400 ml-0.5">vs previous</span>
        </span>
    );
};

export const Kpi = ({ label,value,change,goodWhenUp,hint }) => (
    <div className="viz-root p-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900">
        <div className="capitalize text-xs font-semibold text-stone-500 dark:text-stone-400">{label}</div>
        <div className="mt-1.5 text-xl font-bold tabular-nums tracking-tight text-stone-900 dark:text-stone-100">{value}</div>
        <div className="mt-1 min-h-4">
            {change !== undefined ? <Delta change={change} goodWhenUp={goodWhenUp} /> : null}
            {hint && <div className="text-xs text-stone-500 dark:text-stone-400">{hint}</div>}
        </div>
    </div>
);

export const KpiGrid = ({ children }) => (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">{children}</div>
);

// Status always carries an icon and a word, never colour alone.
const STATES = {
    OK: { label: "In stock",icon: CheckCircle2,color: "var(--status-good)" },
    LOW: { label: "Low stock",icon: AlertTriangle,color: "var(--status-warning)" },
    OUT: { label: "Out of stock",icon: XCircle,color: "var(--status-critical)" },
};
export const StockState = ({ state }) => {
    const meta = STATES[state] ?? STATES.OK;
    const Icon = meta.icon;
    return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-stone-700 dark:text-stone-200">
            <Icon className="w-3.5 h-3.5" style={{ color: meta.color }} />
            {meta.label}
        </span>
    );
};

export const Empty = ({ children = "Nothing in this period." }) => (
    <div className="py-10 text-center text-sm text-stone-500 dark:text-stone-400">{children}</div>
);

/* ------------------------------------------------------------- CSV export */

const csvCell = (value) => {
    if (value === null || value === undefined) return "";
    const text = String(value);
    // Stop spreadsheet apps from running cell text as a formula.
    const safe = /^[=+\-@\t\r]/.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g,'""')}"` : safe;
};

export const downloadCsv = (filename,columns,rows) => {
    const lines = [
        columns.map((c) => csvCell(c.label)).join(","),
        ...rows.map((row) => columns.map((c) => csvCell(c.csv ? c.csv(row) : row[c.key])).join(",")),
    ];
    // BOM so Excel reads ₹ and other characters correctly.
    const blob = new Blob(["﻿" + lines.join("\r\n")],{ type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
};

export const CsvButton = ({ onClick }) => (
    <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-gold-700 hover:border-gold-300"
    >
        <Download className="w-3 h-3" /> CSV
    </button>
);

/* ------------------------------------------------------------ Data table */

// columns: [{ key, label, align, render(row), sortValue(row), csv(row) }]
export const DataTable = ({ columns,rows,filename,initialSort,pageSize = 10,empty,onRowClick }) => {
    const [sort,setSort] = useState(initialSort ?? null);
    const [showAll,setShowAll] = useState(false);

    const sorted = useMemo(() => {
        if (!sort) return rows;
        const column = columns.find((c) => c.key === sort.key);
        const value = (row) => (column?.sortValue ? column.sortValue(row) : row[sort.key]);
        return [...rows].sort((a,b) => {
            const x = value(a);
            const y = value(b);
            if (x === y) return 0;
            if (x === null || x === undefined) return 1;
            if (y === null || y === undefined) return -1;
            const result = typeof x === "string" ? x.localeCompare(y) : x - y;
            return sort.dir === "asc" ? result : -result;
        });
    },[rows,sort,columns]);

    const visible = showAll ? sorted : sorted.slice(0,pageSize);

    if (rows.length === 0) return <Empty>{empty}</Empty>;

    return (
        <div>
            <div className="flex justify-end mb-2 no-print">
                {filename && <CsvButton onClick={() => downloadCsv(filename,columns,sorted)} />}
            </div>
            <div className="overflow-x-auto rounded-xl border border-stone-100 dark:border-stone-800">
                <table className="w-full text-xs text-left whitespace-nowrap text-stone-700 dark:text-stone-200">
                    <thead className="bg-stone-50 dark:bg-stone-950/40 text-xs font-semibold text-stone-500 dark:text-stone-400">
                        <tr>
                            {columns.map((column) => {
                                const active = sort?.key === column.key;
                                return (
                                    <th key={column.key} className={`px-3 py-2 ${column.align === "right" ? "text-right" : ""}`}>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setSort({
                                                    key: column.key,
                                                    dir: active && sort.dir === "desc" ? "asc" : "desc",
                                                })
                                            }
                                            className={`inline-flex items-center gap-0.5 font-semibold hover:text-stone-700 dark:hover:text-stone-200 ${active ? "text-stone-700 dark:text-stone-200" : ""}`}
                                        >
                                            {column.label}
                                            {active && (sort.dir === "desc" ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />)}
                                        </button>
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {visible.map((row,index) => (
                            <tr
                                key={row.id ?? row.variantId ?? row.code ?? row.userId ?? row.period ?? index}
                                onClick={onRowClick ? () => onRowClick(row) : undefined}
                                className={onRowClick ? "cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-950/30" : ""}
                            >
                                {columns.map((column) => (
                                    <td key={column.key} className={`px-3 py-2 ${column.align === "right" ? "text-right tabular-nums" : ""}`}>
                                        {column.render ? column.render(row) : row[column.key] ?? "-"}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {rows.length > pageSize && (
                <button
                    type="button"
                    onClick={() => setShowAll((v) => !v)}
                    className="mt-2 text-xs font-semibold text-gold-700 hover:underline no-print"
                >
                    {showAll ? "Show fewer" : `Show all ${rows.length}`}
                </button>
            )}
        </div>
    );
};

/* ------------------------------------------------------- Chart or table */

// Every chart can flip to its table (needed for the low-contrast orange,
// screen readers and exact numbers).
export const ChartOrTable = ({ chart,table }) => {
    const [view,setView] = useState("chart");
    return (
        <div>
            <div className="flex justify-end gap-1 mb-2 no-print" role="tablist">
                {[["chart","Chart",BarChart3],["table","Table",Table2]].map(([key,label,Icon]) => (
                    <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={view === key}
                        onClick={() => setView(key)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold ${view === key ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900" : "text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"}`}
                    >
                        <Icon className="w-3 h-3" /> {label}
                    </button>
                ))}
            </div>
            {view === "chart" ? chart : table}
        </div>
    );
};

/* ------------------------------------------------------------------ Charts */

const ChartTooltip = ({ active,payload,label,granularity,series }) => {
    if (!active || !payload?.length) return null;
    return (
        <div className="rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 shadow-lg text-xs">
            <div className="mb-1 font-semibold text-stone-900 dark:text-stone-100">{periodLabel(label,granularity)}</div>
            {series.map((s) => {
                const entry = payload.find((p) => p.dataKey === s.key);
                return (
                    <div key={s.key} className="flex items-center justify-between gap-4 text-stone-600 dark:text-stone-300">
                        <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />
                            {s.label}
                        </span>
                        <span className="font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                            {s.format(entry?.value ?? 0)}
                        </span>
                    </div>
                );
            })}
        </div>
    );
};

const Legend = ({ series }) =>
    series.length < 2 ? null : (
        <div className="flex flex-wrap gap-4 mb-2 text-xs text-stone-600 dark:text-stone-300">
            {series.map((s) => (
                <span key={s.key} className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />
                    {s.label}
                </span>
            ))}
        </div>
    );

const axisProps = {
    tick: { fill: "var(--axis)",fontSize: 10 },
    axisLine: false,
    tickLine: false,
};

// One measure over time: area with a crosshair tooltip.
export const TrendArea = ({ data,dataKey,label,format,granularity,height = 240 }) => {
    const series = [{ key: dataKey,label,color: "var(--series-1)",format }];
    return (
        <div style={{ height }}>
            <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 8,right: 8,left: 0,bottom: 0 }}>
                    <defs>
                        <linearGradient id={`fill-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.25} />
                            <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
                        </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--grid)" />
                    <XAxis dataKey="period" {...axisProps} tickFormatter={(v) => dateLabel(v,granularity)} minTickGap={24} />
                    <YAxis {...axisProps} width={56} tickFormatter={format === money ? moneyShort : num} allowDecimals={false} />
                    <Tooltip
                        cursor={{ stroke: "var(--axis)",strokeDasharray: "3 3" }}
                        content={<ChartTooltip granularity={granularity} series={series} />}
                    />
                    <Area
                        // Straight segments: a smoothed curve would invent sales between points.
                        type="linear"
                        dataKey={dataKey}
                        stroke="var(--series-1)"
                        strokeWidth={2}
                        fill={`url(#fill-${dataKey})`}
                        dot={data.length <= 31 ? { r: 3,fill: "var(--series-1)",strokeWidth: 0 } : false}
                        activeDot={{ r: 5,stroke: "white",strokeWidth: 2 }}
                    />
                </AreaChart>
            </ResponsiveContainer>
        </div>
    );
};

// Counts over time; two series stack (e.g. first-time + returning buyers).
export const TrendBars = ({ data,series,granularity,height = 220,stacked = true }) => {
    const withColors = series.map((s,i) => ({ format: num,color: `var(--series-${i + 1})`,...s }));
    return (
        <div>
            <Legend series={withColors} />
            <div style={{ height }}>
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data} margin={{ top: 8,right: 8,left: 0,bottom: 0 }} barCategoryGap="20%">
                        <CartesianGrid vertical={false} stroke="var(--grid)" />
                        <XAxis dataKey="period" {...axisProps} tickFormatter={(v) => dateLabel(v,granularity)} minTickGap={24} />
                        <YAxis {...axisProps} width={40} allowDecimals={false} />
                        <Tooltip
                            cursor={{ fill: "var(--grid)",opacity: 0.6 }}
                            content={<ChartTooltip granularity={granularity} series={withColors} />}
                        />
                        {withColors.map((s,i) => (
                            <Bar
                                key={s.key}
                                dataKey={s.key}
                                stackId={stacked ? "a" : undefined}
                                fill={s.color}
                                // 2px surface gap between stacked segments
                                stroke="var(--surface)"
                                strokeWidth={withColors.length > 1 ? 2 : 0}
                                radius={i === withColors.length - 1 || !stacked ? [4,4,0,0] : 0}
                                maxBarSize={36}
                            />
                        ))}
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
};

// Ranked magnitudes as labelled HTML bars: name, bar, value, all readable.
export const BarList = ({ rows,label,value,format = num,secondary,empty }) => {
    if (!rows.length) return <Empty>{empty}</Empty>;
    const max = Math.max(...rows.map(value),0) || 1;
    return (
        <ul className="space-y-2.5">
            {rows.map((row,index) => (
                <li key={label(row) + index} title={`${label(row)}: ${format(value(row))}`}>
                    <div className="flex items-baseline justify-between gap-3 text-xs">
                        <span className="truncate text-stone-700 dark:text-stone-200">{label(row)}</span>
                        <span className="tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                            {format(value(row))}
                            {secondary && <span className="ml-2 font-normal text-stone-500 dark:text-stone-400">{secondary(row)}</span>}
                        </span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                        <div
                            className="h-full rounded-full"
                            style={{ width: `${Math.max((value(row) / max) * 100,value(row) > 0 ? 2 : 0)}%`,background: "var(--series-1)" }}
                        />
                    </div>
                </li>
            ))}
        </ul>
    );
};
