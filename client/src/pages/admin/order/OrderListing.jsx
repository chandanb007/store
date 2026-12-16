import { useApp } from "../../../contexts/AppContext.jsx";
import {
    ShoppingCart,
    UserRound,
    CalendarClock,
    Edit2,
    RefreshCw,
} from "lucide-react";
import Pagination from "../../common/Pagination.jsx";
import { useEffect,useState } from "react";
import { useSearchParams } from "react-router-dom";
import Filters from "../../common/Filters.jsx";
import { InvoiceButton } from "../../../components/InvoiceButton.jsx";
import Update,{ StatusBadge,formatStatus,getPaymentStatusClasses } from "./Update.jsx";

const PAGE_SIZE = 10;

const STATUS_TABS = [
    ["","All"],
    ["PENDING","Pending"],
    ["PAID","Paid"],
    ["PROCESSING","Processing"],
    ["SHIPPED","Shipped"],
    ["DELIVERED","Delivered"],
    ["CANCELLED","Cancelled"],
];

const filterConfig = [
    {
        name: "paymentStatus",
        label: "Payment Status",
        type: "select",
        options: [
            { label: "Pending",value: "PENDING" },
            { label: "Received",value: "SUCCESS" },
            { label: "Failed",value: "FAILED" },
            { label: "Refunded",value: "REFUNDED" },
        ],
        width: "sm",
    },
    {
        name: "paymentMethod",
        label: "Payment Method",
        type: "select",
        options: [
            { label: "Cash on delivery",value: "COD" },
            { label: "Online",value: "OTHER" },
        ],
        width: "sm",
    },
    {
        name: "orderNumber",
        label: "Order Number",
        type: "text",
        placeholder: "Search with order number...",
        width: "lg",
    },
    {
        name: "customer",
        label: "Customer name",
        type: "text",
        placeholder: "Search with customer name...",
        width: "lg",
    },
    {
        name: "minPrice",
        label: "Min order total",
        type: "number",
        placeholder: "₹ 0",
        width: "sm",
    },
    {
        name: "maxPrice",
        label: "Max order total",
        type: "number",
        placeholder: "₹10,000",
        width: "sm",
    },
    {
        name: "from",
        label: "From date",
        type: "date",
        width: "sm",
    },
    {
        name: "to",
        label: "To date",
        type: "date",
        width: "sm",
    },
];

const EMPTY_FILTERS = {
    status: "",
    paymentStatus: "",
    paymentMethod: "",
    orderNumber: "",
    customer: "",
    minPrice: "",
    maxPrice: "",
    from: "",
    to: "",
};

// Only send filters that have a value.
const toQuery = (filters,page) => {
    const query = { page,pageSize: PAGE_SIZE };
    for (const [key,value] of Object.entries(filters)) {
        if (value !== "" && value !== null && value !== undefined) query[key] = value;
    }
    return query;
};

const formatDate = (date) => {
    if (!date) return "-";
    return new Date(date).toLocaleDateString("en-IN",{
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });
};

const formatCurrency = (amount) => {
    if (amount === null || amount === undefined) return "-";
    return `₹${Number(amount).toLocaleString("en-IN",{
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
};

export const OrderListing = () => {
    const { orders,getOrders,getAdminOrder,updateAdminOrder,getProductByName } = useApp();
    const orderList = orders?.orders ?? [];
    const pagination = orders?.pagination;
    const statusCounts = orders?.statusCounts ?? {};
    const totalOrders = Object.values(statusCounts).reduce((sum,count) => sum + count,0);

    // Links (e.g. from Stats Overview) can open the list pre-filtered,
    // /admin/orders?status=PENDING, or with one order open, ?order=45.
    const [searchParams] = useSearchParams();
    const initialFilters = Object.fromEntries(
        Object.keys(EMPTY_FILTERS).map((key) => [key,searchParams.get(key) ?? EMPTY_FILTERS[key]]),
    );

    // Filters being typed, and the ones the list was loaded with.
    const [filters,setFilters] = useState(initialFilters);
    const [applied,setApplied] = useState(initialFilters);
    const [page,setPage] = useState(1);
    const [loading,setLoading] = useState(false);
    const [orderId,setOrderId] = useState(() => Number(searchParams.get("order")) || null);

    const load = async (nextFilters = applied,nextPage = page) => {
        setLoading(true);
        await getOrders(toQuery(nextFilters,nextPage));
        setLoading(false);
    };

    useEffect(() => {
        load(initialFilters,1);
    },[]);

    const handlePageChange = (nextPage) => {
        setPage(nextPage);
        load(applied,nextPage);
    };
    const handleFilterChange = (name,value) => {
        setFilters((prev) => ({ ...prev,[name]: value }));
    };
    const applyFilters = (nextFilters) => {
        setFilters(nextFilters);
        setApplied(nextFilters);
        setPage(1);
        load(nextFilters,1);
    };
    const handleApplyFilters = () => applyFilters(filters);
    const handleClearFilters = () => applyFilters(EMPTY_FILTERS);
    const handleStatusTab = (status) => applyFilters({ ...filters,status });

    return (
        <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
                {STATUS_TABS.map(([status,label]) => {
                    const count = status ? statusCounts[status] ?? 0 : totalOrders;
                    const active = applied.status === status;
                    return (
                        <button
                            key={label}
                            type="button"
                            onClick={() => handleStatusTab(status)}
                            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${active
                                ? "border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900"
                                : "border-stone-200 text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
                                }`}
                        >
                            {label}
                            <span className="ml-1.5 opacity-60">{count}</span>
                        </button>
                    );
                })}
                <button
                    type="button"
                    onClick={() => load()}
                    title="Refresh"
                    className="ml-auto p-2 rounded-full border border-stone-200 dark:border-stone-700 text-stone-500 hover:text-gold-600"
                >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                </button>
            </div>

            <Filters
                filters={filterConfig}
                values={filters}
                onChange={handleFilterChange}
                onApply={handleApplyFilters}
                onClear={handleClearFilters}
            />

            <div className="overflow-hidden rounded-2xl border border-stone-200/40 bg-white text-xs shadow-xs transition-all duration-300 hover:shadow-md dark:border-stone-800/30 dark:bg-stone-900/60">
                <div className="overflow-x-auto">
                    <table className="w-full text-left font-sans text-[#2D2926] dark:text-stone-100">
                        <thead>
                            <tr className="border-b border-stone-100 bg-[#FDFCF8] text-[9px] font-bold uppercase tracking-widest text-stone-400 dark:border-stone-800 dark:bg-stone-950/20">
                                <th className="px-4 py-3">#</th>
                                <th className="px-4 py-3">Order Number</th>
                                <th className="px-4 py-3">Customer</th>
                                <th className="px-4 py-3">Order Date</th>
                                <th className="px-4 py-3">Items</th>
                                <th className="px-4 py-3">Status</th>
                                <th className="px-4 py-3">Payment</th>
                                <th className="px-4 py-3 text-right">Grand Total</th>
                                <th className="px-4 py-3 text-center">Admin Controls</th>
                            </tr>
                        </thead>

                        <tbody className={`divide-y divide-stone-100 whitespace-nowrap font-medium text-stone-700 dark:divide-stone-800/40 dark:text-stone-300 ${loading ? "opacity-60" : ""}`}>
                            {orderList.length === 0 ? (
                                <tr>
                                    <td colSpan={9} className="px-4 py-10 text-center text-stone-400">
                                        {loading ? "Loading orders..." : "No orders found."}
                                    </td>
                                </tr>
                            ) : (
                                orderList.map((order,index) => (
                                    <tr
                                        key={order.id}
                                        onClick={() => setOrderId(order.id)}
                                        className="cursor-pointer hover:bg-[#FDFCF8] dark:hover:bg-stone-950/10 transition-colors"
                                    >
                                        <td className="py-3 px-4 text-stone-400">
                                            {((pagination?.page ?? 1) - 1) * (pagination?.pageSize ?? PAGE_SIZE) + index + 1}
                                        </td>
                                        <td className="py-3 px-4">
                                            <span className="px-2 py-0.5 rounded-full bg-gold-100 dark:bg-gold-900/20 text-[10px] font-bold uppercase tracking-wider text-gold-700 dark:text-gold-200 flex items-center gap-1 w-fit border border-[#D4AF37]/20">
                                                <ShoppingCart className="w-3 h-3 text-gold-600" />
                                                {order.orderNumber}
                                            </span>
                                        </td>
                                        <td className="py-3 px-4">
                                            <span className="font-bold text-xs flex items-center gap-1.5">
                                                <UserRound className="w-3 h-3 text-gold-600" />
                                                {order.fullName}
                                            </span>
                                        </td>
                                        <td className="py-3 px-4">
                                            <span className="font-mono text-xs flex items-center gap-1.5">
                                                <CalendarClock className="w-3 h-3 text-gold-600" />
                                                {formatDate(order.createdAt)}
                                            </span>
                                        </td>
                                        <td className="py-3 px-4">
                                            {(order.items ?? []).reduce((sum,item) => sum + item.qty,0)}
                                        </td>
                                        <td className="py-3 px-4">
                                            <StatusBadge status={order.status} />
                                        </td>
                                        <td className="py-3 px-4">
                                            {order.payment ? (
                                                <span className="flex items-center gap-1.5">
                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${getPaymentStatusClasses(order.payment.paymentStatus)}`}>
                                                        {order.payment.paymentStatus === "SUCCESS" ? "Received" : formatStatus(order.payment.paymentStatus)}
                                                    </span>
                                                    <span className="text-[10px] text-stone-400">{order.payment.paymentMethod}</span>
                                                </span>
                                            ) : "-"}
                                        </td>
                                        <td className="py-3 px-4 text-right font-bold font-mono">
                                            {formatCurrency(order.grandTotal)}
                                        </td>
                                        <td className="py-3 px-4 text-center">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setOrderId(order.id);
                                                }}
                                                className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-800 text-stone-400 hover:text-gold-500 hover:border-gold-300 dark:hover:border-gold-700 hover:scale-105 transition-all cursor-pointer"
                                                title="Open order"
                                            >
                                                <Edit2 className="w-3.5 h-3.5" />
                                            </button>
                                            <InvoiceButton
                                                order={order}
                                                label=""
                                                iconClassName="w-3.5 h-3.5"
                                                className="ml-1.5 p-1.5 rounded-lg border border-stone-200 dark:border-stone-800 text-stone-400 hover:text-gold-500 hover:border-gold-300 dark:hover:border-gold-700 transition-all"
                                            />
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

            {orderId && (
                <Update
                    orderId={orderId}
                    fetchOrder={getAdminOrder}
                    updateOrder={updateAdminOrder}
                    getProductByName={getProductByName}
                    // Refresh the list (and the tab counts) after each save.
                    onSaved={() => load()}
                    onClose={() => setOrderId(null)}
                />
            )}
        </>
    );
};
