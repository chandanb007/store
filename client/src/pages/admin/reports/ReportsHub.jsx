import { useEffect,useRef,useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
    BarChart3,
    TrendingUp,
    Package,
    Boxes,
    Users,
    Ticket,
    Truck,
    RefreshCw,
    Printer,
    Loader2,
    AlertCircle,
} from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as reportService from "../../../services/admin/reportService.js";
import Update from "../order/Update.jsx";
import { VizStyle,dateTime } from "./ui.jsx";
import {
    SalesReport,
    ProductReport,
    InventoryReport,
    CustomerReport,
    CouponReport,
    OperationsReport,
} from "./sections.jsx";

const REPORTS = [
    { key: "sales",label: "Sales",icon: TrendingUp,blurb: "Revenue, orders, payments and cancellations." },
    { key: "products",label: "Products",icon: Package,blurb: "Best sellers, categories, demand and products not selling." },
    { key: "inventory",label: "Inventory",icon: Boxes,blurb: "Stock levels, what's running out and the stock ledger." },
    { key: "customers",label: "Customers",icon: Users,blurb: "Sign-ups, first-time vs returning buyers and top customers." },
    { key: "coupons",label: "Coupons",icon: Ticket,blurb: "What each coupon cost and what it brought in." },
    { key: "operations",label: "Fulfilment",icon: Truck,blurb: "Backlog, overdue orders, delivery times and locations." },
];

const toKey = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;

// Date presets, computed in the browser's local time.
const PRESETS = {
    "7d": ["Last 7 days",() => { const t = new Date(); const f = new Date(); f.setDate(t.getDate() - 6); return [f,t]; }],
    "30d": ["Last 30 days",() => { const t = new Date(); const f = new Date(); f.setDate(t.getDate() - 29); return [f,t]; }],
    "90d": ["Last 90 days",() => { const t = new Date(); const f = new Date(); f.setDate(t.getDate() - 89); return [f,t]; }],
    month: ["This month",() => { const t = new Date(); return [new Date(t.getFullYear(),t.getMonth(),1),t]; }],
    lastMonth: ["Last month",() => { const t = new Date(); return [new Date(t.getFullYear(),t.getMonth() - 1,1),new Date(t.getFullYear(),t.getMonth(),0)]; }],
    year: ["This year",() => { const t = new Date(); return [new Date(t.getFullYear(),0,1),t]; }],
    "12m": ["Last 12 months",() => { const t = new Date(); const f = new Date(t.getFullYear(),t.getMonth() - 11,1); return [f,t]; }],
};
const DEFAULT_PRESET = "30d";

export const ReportsHub = () => {
    const { getAdminOrder,updateAdminOrder,getProductByName } = useApp();
    // Report, range and grouping live in the URL, so a view can be bookmarked or shared.
    const [params,setParams] = useSearchParams();
    const report = REPORTS.some((r) => r.key === params.get("report")) ? params.get("report") : "sales";
    const preset = params.get("range") ?? (params.get("from") ? "custom" : DEFAULT_PRESET);
    const [presetFrom,presetTo] = PRESETS[preset]?.[1]() ?? [];
    const from = preset === "custom" ? params.get("from") ?? "" : toKey(presetFrom);
    const to = preset === "custom" ? params.get("to") ?? "" : toKey(presetTo);
    const groupBy = params.get("groupBy") ?? "";

    const [data,setData] = useState(null);
    const [loading,setLoading] = useState(false);
    const [error,setError] = useState("");
    const [lowStock,setLowStock] = useState("5");
    const [orderId,setOrderId] = useState(null);
    const requestId = useRef(0);

    const update = (changes) => {
        const next = new URLSearchParams(params);
        for (const [key,value] of Object.entries(changes)) {
            if (value === "" || value === null || value === undefined) next.delete(key);
            else next.set(key,value);
        }
        setParams(next,{ replace: true });
    };

    const load = async () => {
        if (!from || !to) return;
        // Ignore answers to older requests when the user clicks quickly.
        const id = ++requestId.current;
        setLoading(true);
        setError("");
        try {
            const response = await reportService.getReport(report,{
                from,
                to,
                groupBy,
                ...(report === "inventory" ? { lowStock } : {}),
            });
            if (id === requestId.current) setData(response.data.data);
        } catch (err) {
            if (id === requestId.current) {
                setError(err.response?.data?.message || "Unable to load this report.");
                setData(null);
            }
        } finally {
            if (id === requestId.current) setLoading(false);
        }
    };

    useEffect(() => {
        // Wait for typing in the low-stock box to settle.
        const timer = setTimeout(load,report === "inventory" ? 250 : 0);
        return () => clearTimeout(timer);
    },[report,from,to,groupBy,lowStock]);

    const current = REPORTS.find((r) => r.key === report);
    const showData = data && data.type === report;

    return (
        <div className="space-y-4">
            <VizStyle />

            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                        <BarChart3 className="w-5 h-5 text-gold-700 dark:text-gold-400" />
                        Reports Hub
                    </h1>
                    <p className="text-xs text-stone-500 dark:text-stone-400">{current.blurb}</p>
                </div>
                <div className="flex items-center gap-2 no-print">
                    <button type="button" onClick={load} title="Refresh" className="p-2 rounded-full border border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:text-gold-700">
                        <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
                    </button>
                    <button type="button" onClick={() => window.print()} title="Print or save as PDF" className="p-2 rounded-full border border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:text-gold-700">
                        <Printer className="w-4 h-4" />
                    </button>
                </div>
            </div>

            {/* Report tabs */}
            <div className="flex gap-1 overflow-x-auto no-print" role="tablist">
                {REPORTS.map(({ key,label,icon: Icon }) => (
                    <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={report === key}
                        onClick={() => update({ report: key })}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition ${report === key
                            ? "border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900"
                            : "border-stone-200 text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
                            }`}
                    >
                        <Icon className="w-3.5 h-3.5" />
                        {label}
                    </button>
                ))}
            </div>

            {/* Filters: one row above the charts */}
            <div className="flex flex-wrap items-end gap-3 p-3 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 no-print">
                <label className="text-xs font-semibold text-stone-500 dark:text-stone-400 capitalize">
                    Period
                    <select
                        value={preset}
                        onChange={(e) => {
                            const value = e.target.value;
                            if (value === "custom") update({ range: "custom",from,to });
                            else update({ range: value === DEFAULT_PRESET ? "" : value,from: "",to: "" });
                        }}
                        className="mt-1 block h-8 px-2 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-xs normal-case tracking-normal font-medium text-stone-700 dark:text-stone-200"
                    >
                        {Object.entries(PRESETS).map(([key,[label]]) => (
                            <option key={key} value={key}>{label}</option>
                        ))}
                        <option value="custom">Custom dates</option>
                    </select>
                </label>
                <label className="text-xs font-semibold text-stone-500 dark:text-stone-400 capitalize">
                    From
                    <input
                        type="date"
                        value={from}
                        max={to}
                        onChange={(e) => update({ range: "custom",from: e.target.value,to })}
                        className="mt-1 block h-8 px-2 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-xs normal-case tracking-normal text-stone-700 dark:text-stone-200"
                    />
                </label>
                <label className="text-xs font-semibold text-stone-500 dark:text-stone-400 capitalize">
                    To
                    <input
                        type="date"
                        value={to}
                        min={from}
                        onChange={(e) => update({ range: "custom",from,to: e.target.value })}
                        className="mt-1 block h-8 px-2 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-xs normal-case tracking-normal text-stone-700 dark:text-stone-200"
                    />
                </label>
                <label className="text-xs font-semibold text-stone-500 dark:text-stone-400 capitalize">
                    Group by
                    <select
                        value={groupBy}
                        onChange={(e) => update({ groupBy: e.target.value })}
                        className="mt-1 block h-8 px-2 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-xs normal-case tracking-normal font-medium text-stone-700 dark:text-stone-200"
                    >
                        <option value="">Automatic</option>
                        <option value="day">Day</option>
                        <option value="week">Week</option>
                        <option value="month">Month</option>
                    </select>
                </label>
                {showData && (
                    <p className="ml-auto text-xs text-stone-500 dark:text-stone-400 text-right">
                        {data.range.from} to {data.range.to} ({data.range.days} days), by {data.range.granularity}
                        <br />
                        compared with {data.range.previousFrom} to {data.range.previousTo} • updated {dateTime(data.generatedAt)}
                    </p>
                )}
            </div>

            {error && (
                <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-200 dark:bg-red-900/20 dark:border-red-900/40 dark:text-red-400">
                    <AlertCircle className="w-4 h-4" /> {error}
                </div>
            )}

            {!showData ? (
                !error && (
                    <div className="py-24 flex items-center justify-center gap-2 text-stone-500 dark:text-stone-400">
                        <Loader2 className="w-5 h-5 animate-spin" /> Building the report...
                    </div>
                )
            ) : (
                <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={loading}>
                    {report === "sales" && <SalesReport data={data} />}
                    {report === "products" && <ProductReport data={data} />}
                    {report === "inventory" && <InventoryReport data={data} lowStock={lowStock} onLowStockChange={setLowStock} />}
                    {report === "customers" && <CustomerReport data={data} />}
                    {report === "coupons" && <CouponReport data={data} />}
                    {report === "operations" && <OperationsReport data={data} onOpenOrder={setOrderId} />}
                </div>
            )}

            {orderId && (
                <Update
                    orderId={orderId}
                    fetchOrder={getAdminOrder}
                    updateOrder={updateAdminOrder}
                    getProductByName={getProductByName}
                    onSaved={load}
                    onClose={() => setOrderId(null)}
                />
            )}
        </div>
    );
};
