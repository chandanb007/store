import { useEffect,useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
    Users,
    UserCheck,
    UserX,
    UserPlus,
    ShoppingBag,
    IndianRupee,
    RefreshCw,
    Mail,
    Phone,
    Eye,
} from "lucide-react";
import Filters from "../../common/Filters.jsx";
import Pagination from "../../common/Pagination.jsx";
import * as customerService from "../../../services/admin/customerService.js";
import CustomerDetail from "./CustomerDetail.jsx";
import { useApp } from "../../../contexts/AppContext.jsx";
import { isOwner } from "../../../helpers/access.js";
import { formatMoney,formatDate } from "./format.js";
import { Avatar } from "../../../components/Avatar.jsx";

const PAGE_SIZE = 10;

const filterConfig = [
    {
        name: "search",
        label: "Search",
        type: "text",
        placeholder: "Name, email or mobile...",
        width: "lg",
    },
    {
        name: "status",
        label: "Account",
        type: "select",
        allLabel: "All accounts",
        options: [
            { label: "Active",value: "active" },
            { label: "Blocked",value: "blocked" },
        ],
        width: "sm",
    },
    {
        name: "orders",
        label: "Orders",
        type: "select",
        allLabel: "Any orders",
        options: [
            { label: "Has ordered",value: "with" },
            { label: "Never ordered",value: "without" },
        ],
        width: "sm",
    },
    {
        name: "role",
        label: "Role",
        type: "select",
        allLabel: "Customers",
        options: [
            { label: "Staff",value: "STAFF" },
            { label: "Owners",value: "ADMIN" },
            { label: "Everyone",value: "ALL" },
        ],
        width: "sm",
    },
    {
        name: "sort",
        label: "Sort by",
        type: "select",
        allLabel: "Newest first",
        options: [
            { label: "Oldest first",value: "oldest" },
            { label: "Name (A–Z)",value: "name" },
            { label: "Top spenders",value: "spent" },
            { label: "Most orders",value: "orders" },
            { label: "Recent order",value: "lastOrder" },
        ],
        width: "sm",
    },
    { name: "from",label: "Joined from",type: "date",width: "sm" },
    { name: "to",label: "Joined to",type: "date",width: "sm" },
];

const EMPTY_FILTERS = { search: "",status: "",orders: "",role: "",sort: "",from: "",to: "" };

const SummaryCard = ({ icon: Icon,label,value,hint,active,onClick }) => (
    <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        className={`text-left p-4 rounded-2xl border bg-white dark:bg-stone-900 transition ${active
            ? "border-gold-500 ring-2 ring-gold-500/20"
            : "border-stone-200 dark:border-stone-800"
            } ${onClick ? "hover:shadow-md cursor-pointer" : "cursor-default"}`}
    >
        <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">{label}</span>
            <Icon className="w-4 h-4 text-gold-700 dark:text-gold-400" />
        </div>
        <div className="mt-2 text-lg font-bold tabular-nums text-stone-900 dark:text-stone-100">{value}</div>
        {hint && <div className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">{hint}</div>}
    </button>
);

export const Customers = () => {
    const { currentUser } = useApp();
    const [data,setData] = useState(null);
    const [filters,setFilters] = useState(EMPTY_FILTERS);
    const [applied,setApplied] = useState(EMPTY_FILTERS);
    const [page,setPage] = useState(1);
    const [loading,setLoading] = useState(false);
    const [error,setError] = useState("");
    // /admin/customers?customer=12 opens that customer (used by Stats Overview).
    const [searchParams] = useSearchParams();
    const [customerId,setCustomerId] = useState(() => Number(searchParams.get("customer")) || null);

    const load = async (nextFilters = applied,nextPage = page) => {
        try {
            setLoading(true);
            setError("");
            const response = await customerService.getCustomers({
                ...nextFilters,
                page: nextPage,
                pageSize: PAGE_SIZE,
            });
            setData(response.data.data);
        } catch (err) {
            setError(err.response?.data?.message || "Unable to load customers.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load(EMPTY_FILTERS,1);
    },[]);

    const applyFilters = (nextFilters) => {
        setFilters(nextFilters);
        setApplied(nextFilters);
        setPage(1);
        load(nextFilters,1);
    };
    const handlePageChange = (nextPage) => {
        setPage(nextPage);
        load(applied,nextPage);
    };
    // Summary cards double as quick filters.
    const quickFilter = (changes) => applyFilters({ ...EMPTY_FILTERS,...changes });

    const summary = data?.summary;
    const customers = data?.customers ?? [];
    const pagination = data?.pagination;
    const onlyStatus = (status) =>
        applied.status === status && !applied.orders && !applied.search && !applied.role;

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
                <div>
                    <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                        <Users className="w-5 h-5 text-gold-700 dark:text-gold-400" />
                        Customer Logs
                    </h1>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                        Accounts, what they bought and what they did in the store. Click a customer for the full log.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => load()}
                    title="Refresh"
                    className="p-2 rounded-full border border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:text-gold-700"
                >
                    <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
                </button>
            </div>

            {summary && (
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                    <SummaryCard icon={Users} label="Customers" value={summary.total} active={onlyStatus("") && !applied.from} onClick={() => quickFilter({})} />
                    <SummaryCard icon={UserCheck} label="Active" value={summary.active} active={onlyStatus("active")} onClick={() => quickFilter({ status: "active" })} />
                    <SummaryCard icon={UserX} label="Blocked" value={summary.blocked} active={onlyStatus("blocked")} onClick={() => quickFilter({ status: "blocked" })} />
                    <SummaryCard
                        icon={UserPlus}
                        label="New this month"
                        value={summary.newThisMonth}
                        onClick={() => {
                            const start = new Date();
                            start.setDate(1);
                            quickFilter({ from: start.toLocaleDateString("en-CA") });
                        }}
                    />
                    <SummaryCard
                        icon={ShoppingBag}
                        label="Have ordered"
                        value={summary.withOrders}
                        hint={summary.total ? `${Math.round((summary.withOrders / summary.total) * 100)}% of customers` : null}
                        active={applied.orders === "with"}
                        onClick={() => quickFilter({ orders: "with" })}
                    />
                    <SummaryCard icon={IndianRupee} label="Customer revenue" value={formatMoney(summary.revenue)} hint="Excludes cancelled orders" />
                </div>
            )}

            <Filters
                filters={isOwner(currentUser) ? filterConfig : filterConfig.filter((f) => f.name !== "role")}
                values={filters}
                onChange={(name,value) => setFilters((prev) => ({ ...prev,[name]: value }))}
                onApply={() => applyFilters(filters)}
                onClear={() => applyFilters(EMPTY_FILTERS)}
            />

            {error && (
                <div className="px-4 py-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>
            )}

            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white text-sm dark:border-stone-800 dark:bg-stone-900">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-stone-800 dark:text-stone-100">
                        <thead>
                            <tr className="border-b border-stone-100 bg-stone-50 text-xs font-semibold text-stone-500 dark:text-stone-400 dark:border-stone-800 dark:bg-stone-950/20">
                                <th className="px-4 py-3">Customer</th>
                                <th className="px-4 py-3">Contact</th>
                                <th className="px-4 py-3">Joined</th>
                                <th className="px-4 py-3 text-right">Orders</th>
                                <th className="px-4 py-3 text-right">Spent</th>
                                <th className="px-4 py-3">Last Order</th>
                                <th className="px-4 py-3">Account</th>
                                <th className="px-4 py-3 text-center">Log</th>
                            </tr>
                        </thead>
                        <tbody className={`divide-y divide-stone-100 dark:divide-stone-800/40 whitespace-nowrap ${loading ? "opacity-60" : ""}`}>
                            {customers.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="px-4 py-10 text-center text-stone-500 dark:text-stone-400">
                                        {loading ? "Loading customers..." : "No customers match these filters."}
                                    </td>
                                </tr>
                            ) : (
                                customers.map((customer) => (
                                    <tr
                                        key={customer.id}
                                        onClick={() => setCustomerId(customer.id)}
                                        className="cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-950/10"
                                    >
                                        <td className="px-4 py-3">
                                            <div className="flex items-center gap-3">
                                                <Avatar photo={customer.photo} />
                                                <div>
                                                    <div className="font-semibold text-stone-900 dark:text-stone-100 capitalize">
                                                        {customer.name}
                                                        {customer.role !== "CUSTOMER" && (
                                                            <span className="ml-2 px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-xs uppercase text-stone-500 dark:text-stone-400">{customer.role === "ADMIN" ? "Owner" : "Staff"}</span>
                                                        )}
                                                    </div>
                                                    <div className="text-xs text-stone-500 dark:text-stone-400">ID {customer.id}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-stone-600 dark:text-stone-300">
                                            <div className="flex items-center gap-1.5"><Mail className="w-3 h-3 text-stone-500 dark:text-stone-400" />{customer.email}</div>
                                            {customer.mobile && (
                                                <div className="mt-0.5 flex items-center gap-1.5 text-stone-500 dark:text-stone-400"><Phone className="w-3 h-3" />{customer.mobile}</div>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-stone-500 dark:text-stone-400">{formatDate(customer.createdAt)}</td>
                                        <td className="px-4 py-3 text-right font-semibold">{customer.orders}</td>
                                        <td className="px-4 py-3 text-right tabular-nums font-bold">{formatMoney(customer.spent)}</td>
                                        <td className="px-4 py-3 text-stone-500 dark:text-stone-400">{customer.lastOrderAt ? formatDate(customer.lastOrderAt) : "Never"}</td>
                                        <td className="px-4 py-3">
                                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${customer.isEnabled
                                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                                                : "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                                                }`}>
                                                {customer.isEnabled ? "Active" : "Blocked"}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                            <button
                                                type="button"
                                                title="Open customer log"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setCustomerId(customer.id);
                                                }}
                                                className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 hover:text-gold-500 hover:border-gold-300"
                                            >
                                                <Eye className="w-3.5 h-3.5" />
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <Pagination
                currentPage={pagination?.page ?? 1}
                totalPages={pagination?.totalPages ?? 1}
                onPageChange={handlePageChange}
                totalItems={pagination?.totalRecords ?? 0}
                pageSize={pagination?.pageSize ?? PAGE_SIZE}
            />

            {customerId && (
                <CustomerDetail
                    customerId={customerId}
                    onClose={() => setCustomerId(null)}
                    // Status changes and order edits change the list's numbers.
                    onChanged={() => load()}
                />
            )}
        </div>
    );
};
