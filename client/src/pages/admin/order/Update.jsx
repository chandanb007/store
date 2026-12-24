import React,{ useEffect,useMemo,useState } from "react";
import { Avatar } from "../../../components/Avatar.jsx";
import { photo } from "../../../utils/photo.js";
import {
    ArrowLeft,
    Check,
    ChevronDown,
    Clock3,
    CreditCard,
    FileText,
    History,
    Loader2,
    MapPin,
    Package,
    Pencil,
    Plus,
    RefreshCw,
    Save,
    ShoppingBag,
    Trash2,
    User,
    X,
    AlertCircle,
    Ban,
    Truck,
    CheckCircle2,
    CircleDollarSign,
    MessageSquare,
    Minus,
    Sparkles
} from "lucide-react";
import { OrderReturns } from "../returns/OrderReturns.jsx";
import { OnlineRefunds } from "./OnlineRefunds.jsx";
import { InvoiceButton } from "../../../components/InvoiceButton.jsx";

/*
|--------------------------------------------------------------------------
| Update
|--------------------------------------------------------------------------
|
| Props expected:
|
| orderId       : Order ID
| onBack        : () => void
| onSaved       : (order) => void
| onDeleted     : () => void
| fetchOrder    : async (orderId) => order
| updateOrder   : async (orderId, payload) => order
| deleteOrder   : async (orderId) => void
|
|--------------------------------------------------------------------------
*/

// Must match the OrderStatus and PaymentStatus enums in schema.prisma.
const ORDER_STATUSES = [
    "PENDING",
    "PAID",
    "PROCESSING",
    "SHIPPED",
    "DELIVERED",
    "CANCELLED",
];

const PAYMENT_STATUSES = [
    "PENDING",
    "SUCCESS",
    "FAILED",
    "REFUNDED",
];

const PAYMENT_METHODS = [
    "COD",
    "CARD",
    "UPI",
    "NET_BANKING",
    "WALLET",
];

const formatMoney = (value) => {
    const amount = Number(value || 0);

    return `₹${amount.toLocaleString("en-IN",{
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
};

const getImageUrl = (image) => {
    if (!image) return "";

    if (typeof image === "string") {
        return image;
    }

    return image.url || image.path || image.imageUrl || "";
};

const getStatusClasses = (status) => {
    switch (status) {
        case "DELIVERED":
            return "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400";

        case "SHIPPED":
            return "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400";

        case "PROCESSING":
            return "bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400";

        case "PAID":
            return "bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400";

        case "CANCELLED":
            return "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400";

        default:
            return "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400";
    }
};

export const getPaymentStatusClasses = (status) => {
    switch (status) {
        case "SUCCESS":
            return "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400";

        case "FAILED":
            return "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400";

        case "REFUNDED":
            return "bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400";

        default:
            return "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400";
    }
};

export const formatStatus = (status = "") => {
    return status
        .replaceAll("_"," ")
        .toLowerCase()
        .replace(/\b\w/g,(char) => char.toUpperCase());
};

const formatDate = (date) => {
    if (!date) return "-";

    return new Date(date).toLocaleString("en-IN",{
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
};

/* --------------------------------------------------------------------------
| Small reusable components
|-------------------------------------------------------------------------- */

const Card = ({ title,icon: Icon,children,className = "" }) => {
    return (
        <section
            className={`bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl shadow-sm ${className}`}
        >
            {(title || Icon) && (
                <div className="flex items-center gap-2 px-5 py-4 border-b border-stone-200 dark:border-stone-800">
                    {Icon && (
                        <Icon
                            size={17}
                            className="text-stone-500 dark:text-stone-400"
                        />
                    )}

                    <h2 className="text-sm font-semibold text-stone-800 dark:text-stone-100">
                        {title}
                    </h2>
                </div>
            )}

            {children}
        </section>
    );
};

const Field = ({ label,children,className = "" }) => {
    return (
        <div className={className}>
            {label && (
                <label className="capitalize block mb-1.5 text-xs font-medium text-stone-600 dark:text-stone-400">
                    {label}
                </label>
            )}

            {children}
        </div>
    );
};

const Input = (props) => {
    return (
        <input
            {...props}
            className={`w-full px-3 py-2 text-sm rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-800 dark:text-stone-100 outline-none focus:ring-2 focus:ring-stone-400/20 focus:border-stone-400 dark:focus:border-stone-500 transition ${props.className || ""}`}
        />
    );
};

const Select = (props) => {
    return (
        <div className="relative">
            <select
                {...props}
                className={`appearance-none w-full px-3 py-2 pr-9 text-sm rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-800 dark:text-stone-100 outline-none focus:ring-2 focus:ring-stone-400/20 focus:border-stone-400 dark:focus:border-stone-500 transition ${props.className || ""}`}
            />

            <ChevronDown
                size={15}
                className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-stone-500 dark:text-stone-400"
            />
        </div>
    );
};

const Textarea = (props) => {
    return (
        <textarea
            {...props}
            className={`w-full px-3 py-2 text-sm rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-800 dark:text-stone-100 outline-none resize-none focus:ring-2 focus:ring-stone-400/20 focus:border-stone-400 dark:focus:border-stone-500 transition ${props.className || ""}`}
        />
    );
};

export const StatusBadge = ({ status }) => {
    return (
        <span
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${getStatusClasses(
                status
            )}`}
        >
            {formatStatus(status)}
        </span>
    );
};

const ConfirmDialog = ({
    open,
    title,
    message,
    confirmText = "Confirm",
    danger = false,
    loading = false,
    onConfirm,
    onCancel,
}) => {
    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
                className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                onClick={!loading ? onCancel : undefined}
            />

            <div className="relative w-full max-w-md bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-2xl">
                <div className="p-5">
                    <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center mb-4 ${danger
                            ? "bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400"
                            : "bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300"
                            }`}
                    >
                        {danger ? <AlertCircle size={20} /> : <AlertCircle size={20} />}
                    </div>

                    <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                        {title}
                    </h3>

                    <p className="mt-2 text-sm leading-6 text-stone-500 dark:text-stone-400">
                        {message}
                    </p>
                </div>

                <div className="flex justify-end gap-2 px-5 py-4 border-t border-stone-200 dark:border-stone-800">
                    <button
                        type="button"
                        disabled={loading}
                        onClick={onCancel}
                        className="px-4 py-2 text-sm rounded-xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-50"
                    >
                        Cancel
                    </button>

                    <button
                        type="button"
                        disabled={loading}
                        onClick={onConfirm}
                        className={`inline-flex items-center gap-2 px-4 py-2 text-sm rounded-xl text-white disabled:opacity-50 ${danger
                            ? "bg-red-600 hover:bg-red-700"
                            : "bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-white"
                            }`}
                    >
                        {loading && <Loader2 size={15} className="animate-spin" />}
                        {confirmText}
                    </button>
                </div>
            </div>
        </div>
    );
};

/* --------------------------------------------------------------------------
| Loading skeleton
|-------------------------------------------------------------------------- */

const OrderEditSkeleton = () => {
    return (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
            <div className="w-full max-w-[1500px] h-[95vh] bg-stone-50 dark:bg-stone-950 rounded-2xl overflow-hidden">
                <div className="h-full p-4 lg:p-6">
                    <div className="h-8 w-56 rounded bg-stone-200 dark:bg-stone-800" />

                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 mt-5">
                        <div className="xl:col-span-2 space-y-5">
                            <div className="h-52 rounded-2xl bg-stone-200 dark:bg-stone-800" />
                            <div className="h-72 rounded-2xl bg-stone-200 dark:bg-stone-800" />
                            <div className="h-56 rounded-2xl bg-stone-200 dark:bg-stone-800" />
                        </div>

                        <div className="space-y-5">
                            <div className="h-64 rounded-2xl bg-stone-200 dark:bg-stone-800" />
                            <div className="h-80 rounded-2xl bg-stone-200 dark:bg-stone-800" />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

/* --------------------------------------------------------------------------
| Empty / error
|-------------------------------------------------------------------------- */

const ErrorState = ({ message,onRetry }) => {
    return (
        <div className="min-h-screen bg-stone-50 dark:bg-stone-950 flex items-center justify-center p-5">
            <div className="text-center max-w-md">
                <div className="mx-auto w-12 h-12 rounded-full bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 flex items-center justify-center">
                    <AlertCircle size={22} />
                </div>

                <h2 className="mt-4 text-lg font-semibold text-stone-900 dark:text-stone-100">
                    Unable to load order
                </h2>

                <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
                    {message || "Something went wrong while loading this order."}
                </p>

                <button
                    type="button"
                    onClick={onRetry}
                    className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 dark:text-stone-900 text-white text-sm"
                >
                    <RefreshCw size={15} />
                    Try again
                </button>
            </div>
        </div>
    );
};



/* --------------------------------------------------------------------------
| Address
|-------------------------------------------------------------------------- */

const AddressBlock = ({ title,address }) => {
    if (!address) {
        return (
            <div>
                <h3 className="text-xs font-semibold text-stone-500 dark:text-stone-400 font-semibold">
                    {title}
                </h3>

                <p className="mt-3 text-sm text-stone-500 dark:text-stone-400">
                    No address available
                </p>
            </div>
        );
    }

    return (
        <div>
            <div className="flex items-center gap-2">
                <MapPin size={15} className="text-stone-500 dark:text-stone-400" />

                <h3 className="text-xs font-semibold text-stone-500 dark:text-stone-400 font-semibold">
                    {title}
                </h3>
            </div>

            <div className="mt-3 text-sm leading-6 text-stone-700 dark:text-stone-300">
                <div className="font-medium text-stone-900 dark:text-stone-100">
                    {address.name || address.fullName || "-"}
                </div>

                {address.addressLine1 && <div>{address.addressLine1}</div>}
                {address.addressLine2 && <div>{address.addressLine2}</div>}

                <div>
                    {[address.city,address.state,address.pincode || address.postalCode]
                        .filter(Boolean)
                        .join(", ")}
                </div>

                {address.country && <div>{address.country}</div>}

                {address.mobile && (
                    <div className="mt-1 text-stone-500 dark:text-stone-400">{address.mobile}</div>
                )}
            </div>
        </div>
    );
};

/* --------------------------------------------------------------------------
| Main component
|-------------------------------------------------------------------------- */

// Items, discount and shipping can change only before the order ships
// (the server enforces the same rule).
const EDITABLE_STATUSES = ["PENDING","PAID","PROCESSING"];
const FINAL_STATUSES = ["DELIVERED","CANCELLED"];
const STATUS_STEP = { PENDING: 0,PAID: 1,PROCESSING: 2,SHIPPED: 3,DELIVERED: 4 };

const toFormItem = (item) => ({
    key: `item-${item.id}`,
    id: item.id,
    variantId: item.variantId,
    productTitle: item.productTitle,
    variantSku: item.variantSku,
    qty: item.qty,
    unitPrice: item.unitPrice,
    image: item.variant?.productMedia?.[0]?.media?.url || "",
    attributes: (item.variant?.variantValues || []).map(
        (v) => `${v.value?.variantType?.name}: ${v.value?.value}`,
    ),
    stock: item.variant?.qty,
});

const formFromOrder = (order) => ({
    status: order.status,
    paymentStatus: order.payment?.paymentStatus || "PENDING",
    discount: order.discount ?? 0,
    shippingCharge: order.shippingCharge ?? 0,
    remark: "",
    items: (order.items || []).map(toFormItem),
});

// What the server needs to know about the item lines, for comparing too.
const itemsPayload = (items) =>
    items.map((item) =>
        item.id
            ? { id: item.id,qty: Number(item.qty),unitPrice: Number(item.unitPrice) }
            : { variantId: item.variantId,qty: Number(item.qty) },
    );

const Update = ({
    orderId,
    onClose,
    onSaved,
    fetchOrder,
    updateOrder,
    getProductByName,
}) => {
    const [order,setOrder] = useState(null);
    const [form,setForm] = useState(null);
    const [loading,setLoading] = useState(true);
    const [saving,setSaving] = useState(false);
    const [error,setError] = useState("");
    const [confirmCancel,setConfirmCancel] = useState(false);

    // Product search for a new line
    const [searchKey,setSearchKey] = useState(null);
    const [searchText,setSearchText] = useState("");
    const [searchResults,setSearchResults] = useState([]);
    const [searching,setSearching] = useState(false);

    const loadOrder = async () => {
        try {
            setLoading(true);
            setError("");
            const data = await fetchOrder(orderId);
            setOrder(data);
            setForm(formFromOrder(data));
        } catch (err) {
            setError(err.response?.data?.message || err.message || "Unable to load order.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (orderId) loadOrder();
    },[orderId]);

    const isOnline = order?.payment?.paymentMethod === "RAZORPAY";
    // Until the customer has paid, the order can only be cancelled.
    const waitsForPayment = isOnline && order.status === "PENDING" && order.payment.paymentStatus === "PENDING";
    const canEditItems = order ? EDITABLE_STATUSES.includes(order.status) && !waitsForPayment : false;
    const isFinal = order ? FINAL_STATUSES.includes(order.status) : true;
    const isPaid = order?.payment?.paymentStatus === "SUCCESS";

    /* ------------------------------------------------------------------------
    | Totals (same formula as the server)
    |------------------------------------------------------------------------ */

    const subtotal = useMemo(
        () =>
            (form?.items || []).reduce(
                (total,item) => total + Number(item.unitPrice || 0) * Number(item.qty || 0),
                0,
            ),
        [form?.items],
    );
    const discount = Math.min(Number(form?.discount || 0),subtotal);
    const shippingCharge = Number(form?.shippingCharge || 0);

    const itemsChanged =
        order && form
            ? JSON.stringify(itemsPayload(form.items)) !==
              JSON.stringify(itemsPayload(formFromOrder(order).items))
            : false;
    const chargesChanged =
        order && form
            ? Number(form.discount) !== order.discount ||
              Number(form.shippingCharge) !== order.shippingCharge
            : false;
    // Like the server: stored totals stay until an item or charge changes
    // (some orders differ by a rupee of rounding from checkout).
    const totalsChanged = itemsChanged || chargesChanged;
    const shownSubtotal = totalsChanged || !order ? subtotal : order.subtotal;
    const grandTotal = totalsChanged || !order ? subtotal - discount + shippingCharge : order.grandTotal;

    const isDirty =
        order && form
            ? form.status !== order.status ||
              form.paymentStatus !== (order.payment?.paymentStatus || "PENDING") ||
              form.remark.trim() !== "" ||
              itemsChanged ||
              chargesChanged
            : false;

    /* ------------------------------------------------------------------------
    | Form helpers
    |------------------------------------------------------------------------ */

    const updateField = (field,value) =>
        setForm((prev) => ({ ...prev,[field]: value }));

    const updateItem = (key,changes) =>
        setForm((prev) => ({
            ...prev,
            items: prev.items.map((item) => (item.key === key ? { ...item,...changes } : item)),
        }));

    const removeItem = (key) =>
        setForm((prev) => ({
            ...prev,
            items: prev.items.filter((item) => item.key !== key),
        }));

    const addItem = () => {
        const key = `new-${Date.now()}`;
        setForm((prev) => ({
            ...prev,
            items: [
                ...prev.items,
                { key,id: null,variantId: null,productTitle: "",variantSku: "",qty: 1,unitPrice: 0,attributes: [],image: "" },
            ],
        }));
        setSearchKey(key);
        setSearchText("");
        setSearchResults([]);
    };

    const searchProducts = async (text) => {
        setSearchText(text);
        if (text.trim().length < 2) {
            setSearchResults([]);
            return;
        }
        try {
            setSearching(true);
            const results = await getProductByName(text.trim());
            setSearchResults(results?.products || []);
        } finally {
            setSearching(false);
        }
    };

    const pickVariant = (key,product,variant) => {
        if (form.items.some((item) => item.variantId === variant.id && item.key !== key)) {
            setError(`${variant.sku} is already in this order: change its quantity instead.`);
            return;
        }
        const image =
            variant.productMedia?.[0]?.media?.url || product.productMedia?.[0]?.media?.url || "";
        updateItem(key,{
            variantId: variant.id,
            productTitle: product.title,
            variantSku: variant.sku,
            unitPrice: variant.discountedPrice ?? variant.price,
            attributes: (variant.variantValues || []).map(
                (v) => `${v.value?.variantType?.name}: ${v.value?.value}`,
            ),
            image,
            stock: variant.qty,
        });
        setSearchKey(null);
        setSearchResults([]);
    };

    /* ------------------------------------------------------------------------
    | Save / cancel
    |------------------------------------------------------------------------ */

    const save = async (payload) => {
        try {
            setSaving(true);
            setError("");
            const updated = await updateOrder(orderId,payload);
            setOrder(updated);
            setForm(formFromOrder(updated));
            onSaved?.(updated);
            return true;
        } catch (err) {
            setError(err.response?.data?.message || err.message || "Unable to save order.");
            return false;
        } finally {
            setSaving(false);
        }
    };

    const handleSave = async () => {
        if (form.items.some((item) => !item.id && !item.variantId)) {
            setError("Choose a product variant for each new item, or remove the empty line.");
            return;
        }
        const payload = { remark: form.remark };
        if (form.status !== order.status) payload.status = form.status;
        if (form.paymentStatus !== (order.payment?.paymentStatus || "PENDING")) {
            payload.paymentStatus = form.paymentStatus;
        }
        // Only send items and charges when they changed: after shipping
        // the server refuses them even if they are the same.
        if (canEditItems && itemsChanged) payload.items = itemsPayload(form.items);
        if (canEditItems && chargesChanged) {
            payload.discount = Number(form.discount);
            payload.shippingCharge = Number(form.shippingCharge);
        }
        await save(payload);
    };

    const handleCancelOrder = async () => {
        const done = await save({ status: "CANCELLED",remark: form.remark });
        if (done) setConfirmCancel(false);
    };

    const handleClose = () => {
        if (isDirty && !window.confirm("Discard your unsaved changes to this order?")) {
            return;
        }
        onClose?.();
    };

    /* ------------------------------------------------------------------------
    | Loading
    |------------------------------------------------------------------------ */

    if (loading) {
        return <OrderEditSkeleton />;
    }

    if (!order) {
        return (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                <div className="bg-white dark:bg-stone-950 rounded-2xl p-6 max-w-md w-full text-center">
                    <p className="text-sm text-red-600">{error || "Order not found."}</p>
                    <div className="mt-4 flex justify-center gap-2">
                        <button type="button" onClick={loadOrder} className="px-4 py-2 rounded-xl bg-stone-900 text-white text-sm">
                            Try again
                        </button>
                        <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-stone-200 text-sm">
                            Close
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // Statuses the order can move to from here (cancel has its own button).
    const statusOptions = ORDER_STATUSES.filter(
        (status) =>
            status === order.status ||
            (status !== "CANCELLED" && STATUS_STEP[status] > STATUS_STEP[order.status]),
    );
    const shippingAddress = {
        name: order.fullName,
        addressLine1: order.addressLine1,
        addressLine2: order.addressLine2,
        city: order.city,
        state: order.state,
        postalCode: order.postalCode,
        country: order.country,
        mobile: order.phone,
    };
    const customerName =
        [order.user?.firstName,order.user?.lastName].filter(Boolean).join(" ") || order.fullName;

    /* ------------------------------------------------------------------------
    | Render
    |------------------------------------------------------------------------ */

    return (
        <>
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={handleClose}>
                <div
                    className="w-full max-w-[1500px] max-h-[95vh] overflow-y-auto bg-white dark:bg-stone-950 rounded-2xl"
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="sticky top-0 z-20 p-5 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 flex items-center justify-between gap-4">
                        <h2 className="font-serif text-lg font-bold flex items-center gap-3">
                            <Sparkles className="w-5 h-5 text-gold-700 dark:text-gold-400" />
                            Order #{order.orderNumber}
                            <StatusBadge status={order.status} />
                        </h2>
                        <button type="button" onClick={handleClose} title="Close" className="p-2 rounded-full hover:bg-stone-200 dark:hover:bg-stone-800">
                            <X size={18} />
                        </button>
                    </div>

                    {error && (
                        <div className="px-4 lg:px-6 pt-4">
                            <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-400 text-sm">
                                <AlertCircle size={17} />
                                <span className="flex-1">{error}</span>
                                <button type="button" onClick={() => setError("")}>
                                    <X size={16} />
                                </button>
                            </div>
                        </div>
                    )}

                    {isFinal && (
                        <div className="px-4 lg:px-6 pt-4">
                            <div className="px-4 py-3 rounded-xl bg-stone-100 dark:bg-stone-900 text-sm text-stone-600 dark:text-stone-300">
                                This order is {formatStatus(order.status).toLowerCase()}, so it can no longer be changed.
                            </div>
                        </div>
                    )}

                    {order.status === "DELIVERED" && <div className="px-4 lg:px-6 pt-4 empty:hidden"><OrderReturns orderId={order.id} /></div>}

                    <div className="p-4 lg:p-6">
                        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
                            {/* LEFT COLUMN */}
                            <div className="xl:col-span-2 space-y-5">
                                <Card title="Customer Information" icon={User}>
                                    <div className="p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                                        <Avatar photo={order.user?.photo} className="w-12 h-12" />
                                        <div className="min-w-0 flex-1">
                                            <h3 className="font-semibold text-stone-900 dark:text-stone-100 capitalize">{customerName}</h3>
                                            <div className="flex flex-col sm:flex-row gap-1 sm:gap-4 mt-1 text-xs text-stone-500 dark:text-stone-400">
                                                {order.user?.email && <span>{order.user.email}</span>}
                                                {(order.user?.mobile || order.phone) && <span>{order.user?.mobile || order.phone}</span>}
                                            </div>
                                        </div>
                                        {order.user?.id && <span className="text-xs text-stone-500 dark:text-stone-400">Customer ID: {order.user.id}</span>}
                                    </div>
                                </Card>

                                <Card title="Shipping Address" icon={MapPin}>
                                    <div className="p-5">
                                        <AddressBlock title="Deliver to" address={shippingAddress} />
                                    </div>
                                </Card>

                                <Card title={`Order Items (${form.items.length})`} icon={ShoppingBag}>
                                    <div className="p-3 sm:p-5 space-y-3">
                                        {!canEditItems && !isFinal && (
                                            <p className="text-xs text-stone-500 dark:text-stone-400">
                                                Items and charges can't be changed after the order has shipped.
                                            </p>
                                        )}
                                        {canEditItems && isPaid && (
                                            <p className="text-xs text-amber-700 dark:text-amber-400">
                                                This order is paid, so changes that alter its total will be refused.
                                            </p>
                                        )}
                                        {form.items.map((item) => (
                                            <div
                                                key={item.key}
                                                className="p-3 sm:p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-950/50"
                                            >
                                                <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr_auto] gap-4 items-center">
                                                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-stone-100 dark:bg-stone-800 flex items-center justify-center">
                                                        {item.image ? (
                                                            <img src={photo(item.image, 240)} alt={item.productTitle} className="w-full h-full object-cover" />
                                                        ) : (
                                                            <Package size={22} className="text-stone-300 dark:text-stone-400" />
                                                        )}
                                                    </div>

                                                    <div className="min-w-0">
                                                        {item.id || item.variantId ? (
                                                            <>
                                                                <h3 className="font-medium text-sm text-stone-900 dark:text-stone-100 capitalize">
                                                                    {item.productTitle}
                                                                    {!item.id && <span className="ml-2 text-xs uppercase text-emerald-600">New</span>}
                                                                </h3>
                                                                <div className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                                                                    SKU: {item.variantSku}
                                                                    {item.stock !== undefined && item.stock !== null && ` • ${item.stock} more in stock`}
                                                                </div>
                                                                {item.attributes.length > 0 && (
                                                                    <div className="mt-1 flex flex-wrap gap-1">
                                                                        {item.attributes.map((attribute) => (
                                                                            <span key={attribute} className="px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-xs text-stone-600 dark:text-stone-300">
                                                                                {attribute}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </>
                                                        ) : (
                                                            <div className="relative">
                                                                <Input
                                                                    autoFocus
                                                                    placeholder="Search products by name (2+ letters)..."
                                                                    value={searchKey === item.key ? searchText : ""}
                                                                    onFocus={() => setSearchKey(item.key)}
                                                                    onChange={(e) => searchProducts(e.target.value)}
                                                                />
                                                                {searchKey === item.key && searchText.trim().length >= 2 && (
                                                                    <div className="absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 shadow-xl p-1.5">
                                                                        {searching ? (
                                                                            <div className="flex items-center gap-2 px-3 py-3 text-xs text-stone-500 dark:text-stone-400">
                                                                                <Loader2 size={14} className="animate-spin" /> Searching...
                                                                            </div>
                                                                        ) : searchResults.length === 0 ? (
                                                                            <div className="px-3 py-3 text-xs text-stone-500 dark:text-stone-400">No products found.</div>
                                                                        ) : (
                                                                            searchResults.map((product) => (
                                                                                <div key={product.id} className="mb-1">
                                                                                    <div className="px-3 pt-2 text-xs font-semibold text-stone-800 dark:text-stone-100 capitalize">
                                                                                        {product.title}
                                                                                        {(!product.isEnabled || product.deletedAt) && (
                                                                                            <span className="ml-2 text-xs text-amber-600">hidden from store</span>
                                                                                        )}
                                                                                    </div>
                                                                                    {(product.variants || []).map((variant) => (
                                                                                        <button
                                                                                            key={variant.id}
                                                                                            type="button"
                                                                                            disabled={variant.qty < 1 || variant.isEnabled === false || Boolean(product.deletedAt)}
                                                                                            onClick={() => pickVariant(item.key,product,variant)}
                                                                                            className="normal-case w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left text-xs hover:bg-stone-50 dark:hover:bg-stone-900 disabled:opacity-40 disabled:cursor-not-allowed"
                                                                                        >
                                                                                            <span>
                                                                                                {variant.sku}
                                                                                                {(variant.variantValues || []).length > 0 &&
                                                                                                    ` — ${variant.variantValues.map((v) => v.value?.value).join(" / ")}`}
                                                                                            </span>
                                                                                            <span className="text-stone-500 dark:text-stone-400">
                                                                                                {formatMoney(variant.discountedPrice ?? variant.price)} • {variant.qty} in stock
                                                                                            </span>
                                                                                        </button>
                                                                                    ))}
                                                                                </div>
                                                                            ))
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-3 justify-end">
                                                        <div className="flex items-center rounded-xl border border-stone-200 dark:border-stone-700 overflow-hidden">
                                                            <button
                                                                type="button"
                                                                disabled={!canEditItems || Number(item.qty) <= 1}
                                                                onClick={() => updateItem(item.key,{ qty: Number(item.qty) - 1 })}
                                                                className="px-2 py-2 disabled:opacity-40"
                                                                title="Less"
                                                            >
                                                                <Minus size={13} />
                                                            </button>
                                                            <input
                                                                type="number"
                                                                min="1"
                                                                step="1"
                                                                disabled={!canEditItems}
                                                                value={item.qty}
                                                                onChange={(e) => updateItem(item.key,{ qty: e.target.value })}
                                                                className="w-14 text-center text-sm bg-transparent outline-none disabled:opacity-60"
                                                            />
                                                            <button
                                                                type="button"
                                                                disabled={!canEditItems}
                                                                onClick={() => updateItem(item.key,{ qty: Number(item.qty) + 1 })}
                                                                className="px-2 py-2 disabled:opacity-40"
                                                                title="More"
                                                            >
                                                                <Plus size={13} />
                                                            </button>
                                                        </div>
                                                        <div className="text-right">
                                                            {item.id ? (
                                                                <Input
                                                                    type="number"
                                                                    min="0"
                                                                    step="1"
                                                                    disabled={!canEditItems}
                                                                    title="Unit price"
                                                                    value={item.unitPrice}
                                                                    onChange={(e) => updateItem(item.key,{ unitPrice: e.target.value })}
                                                                    className="w-24 text-right"
                                                                />
                                                            ) : (
                                                                <span className="text-xs text-stone-500 dark:text-stone-400" title="New items use the current price">
                                                                    {formatMoney(item.unitPrice)} each
                                                                </span>
                                                            )}
                                                            <div className="mt-1 text-sm font-semibold">
                                                                {formatMoney(Number(item.unitPrice || 0) * Number(item.qty || 0))}
                                                            </div>
                                                        </div>
                                                        {canEditItems && (
                                                            <button
                                                                type="button"
                                                                onClick={() => removeItem(item.key)}
                                                                title="Remove item"
                                                                className="p-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
                                                            >
                                                                <Trash2 size={15} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        ))}

                                        {canEditItems && (
                                            <button
                                                type="button"
                                                onClick={addItem}
                                                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 text-sm text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-900"
                                            >
                                                <Plus size={15} />
                                                Add Item
                                            </button>
                                        )}
                                    </div>
                                </Card>

                                <Card title="Order Timeline" icon={History}>
                                    <div className="p-5">
                                        {order.orderStatusHistory?.length ? (
                                            <div className="relative">
                                                <div className="absolute left-[7px] top-2 bottom-2 w-px bg-stone-200 dark:bg-stone-800" />
                                                <div className="space-y-5">
                                                    {[...order.orderStatusHistory].reverse().map((entry) => (
                                                        <div key={entry.id} className="relative flex gap-4">
                                                            <div className="relative z-10 w-4 h-4 mt-1 rounded-full border-2 border-white dark:border-stone-900 bg-stone-400 dark:bg-stone-500 shrink-0" />
                                                            <div className="flex-1 min-w-0">
                                                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                                                                    <StatusBadge status={entry.status} />
                                                                    <div className="text-xs text-stone-500 dark:text-stone-400">{formatDate(entry.createdAt)}</div>
                                                                </div>
                                                                {entry.remarks && (
                                                                    <p className="mt-1 text-xs leading-5 text-stone-500 dark:text-stone-400">{entry.remarks}</p>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="py-6 text-center text-sm text-stone-500 dark:text-stone-400">
                                                <Clock3 size={22} className="mx-auto mb-2 text-stone-300 dark:text-stone-700" />
                                                No changes recorded yet.
                                            </div>
                                        )}
                                    </div>
                                </Card>
                            </div>

                            {/* RIGHT COLUMN */}
                            <div className="space-y-5">
                                <Card title="Order Information" icon={FileText}>
                                    <div className="p-5 space-y-3 text-xs">
                                        {[
                                            ["Order ID",order.id],
                                            ["Order Number",`#${order.orderNumber || "-"}`],
                                            ["Placed",formatDate(order.createdAt)],
                                            ["Last Updated",formatDate(order.updatedAt)],
                                            ...(order.couponCode ? [["Coupon",`${order.couponCode}${order.couponName ? ` (${order.couponName})` : ""}`]] : []),
                                        ].map(([label,value]) => (
                                            <div key={label} className="flex justify-between gap-4">
                                                <span className="text-stone-500 dark:text-stone-400">{label}</span>
                                                <span className="font-medium text-right">{value}</span>
                                            </div>
                                        ))}
                                    </div>
                                </Card>

                                <Card title="Order Status" icon={CheckCircle2}>
                                    <div className="p-5">
                                        <Field label="Move order to">
                                            <Select
                                                disabled={isFinal || waitsForPayment}
                                                value={form.status}
                                                onChange={(e) => updateField("status",e.target.value)}
                                            >
                                                {(isFinal ? [order.status] : statusOptions).map((status) => (
                                                    <option key={status} value={status}>
                                                        {formatStatus(status)}
                                                    </option>
                                                ))}
                                            </Select>
                                        </Field>
                                        {!isFinal && (
                                            <div className="mt-4 grid grid-cols-2 gap-2">
                                                {[
                                                    ["PAID","Paid",CircleDollarSign],
                                                    ["PROCESSING","Process",RefreshCw],
                                                    ["SHIPPED","Ship",Truck],
                                                    ["DELIVERED","Deliver",CheckCircle2],
                                                ].map(([status,label,Icon]) => (
                                                    <button
                                                        key={status}
                                                        type="button"
                                                        disabled={waitsForPayment || !statusOptions.includes(status)}
                                                        onClick={() => updateField("status",status)}
                                                        className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs border transition disabled:opacity-40 disabled:cursor-not-allowed ${form.status === status
                                                            ? "border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900"
                                                            : "border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800"
                                                            }`}
                                                    >
                                                        <Icon size={13} />
                                                        {label}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                        {waitsForPayment && <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">Waiting for the customer to pay online. If they don't within 30 minutes, the order is cancelled by itself.</p>}
                                        {form.status === "DELIVERED" && order.payment?.paymentMethod === "COD" && form.paymentStatus === "PENDING" && (
                                            <p className="mt-3 text-xs text-stone-500 dark:text-stone-400">
                                                Cash on delivery: the payment will be marked as received.
                                            </p>
                                        )}
                                    </div>
                                </Card>

                                <Card title="Payment" icon={CreditCard}>
                                    <div className="p-5 space-y-4">
                                        <div className="flex justify-between items-center text-xs">
                                            <span className="text-stone-500 dark:text-stone-400">Method</span>
                                            <span className="text-sm font-medium">{isOnline ? `Online${order.payment.remarks ? `, ${order.payment.remarks}` : ""}` : formatStatus(order.payment?.paymentMethod || "-")}</span>
                                        </div>
                                        <div className="flex justify-between items-center text-xs">
                                            <span className="text-stone-500 dark:text-stone-400">Amount</span>
                                            <span className="text-sm font-medium">{formatMoney(order.payment?.amount)}</span>
                                        </div>
                                        <div className="flex justify-between items-center text-xs">
                                            <span className="text-stone-500 dark:text-stone-400">Transaction ID</span>
                                            <span className="font-medium max-w-[180px] truncate">
                                                {order.payment?.gatewayTransactionId || order.payment?.gatewayPaymentId || "-"}
                                            </span>
                                        </div>
                                        {isOnline && order.payment.isTest && <p className="p-2 rounded-lg text-xs border border-amber-300 bg-amber-50 text-amber-900">Test payment: no real money was paid. Don't ship this order.</p>}
                                        {isOnline && <OnlineRefunds payment={order.payment} onDone={() => loadOrder()} />}
                                        <Field label="Payment status">
                                            <Select
                                                disabled={isFinal || isOnline || !order.payment}
                                                value={form.paymentStatus}
                                                onChange={(e) => updateField("paymentStatus",e.target.value)}
                                            >
                                                {PAYMENT_STATUSES.map((status) => (
                                                    <option key={status} value={status}>
                                                        {formatStatus(status)}
                                                    </option>
                                                ))}
                                            </Select>
                                        </Field>
                                    </div>
                                </Card>

                                <Card title="Order Summary" icon={FileText}>
                                    <div className="p-5 space-y-3 text-sm">
                                        <div className="flex justify-between">
                                            <span className="text-stone-500 dark:text-stone-400">Subtotal</span>
                                            <span className="font-medium">{formatMoney(shownSubtotal)}</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-4">
                                            <span className="text-stone-500 dark:text-stone-400">Discount</span>
                                            <Input
                                                type="number"
                                                min="0"
                                                step="1"
                                                disabled={!canEditItems}
                                                value={form.discount}
                                                onChange={(e) => updateField("discount",e.target.value)}
                                                className="w-28 text-right"
                                            />
                                        </div>
                                        <div className="flex items-center justify-between gap-4">
                                            <span className="text-stone-500 dark:text-stone-400">Shipping</span>
                                            <Input
                                                type="number"
                                                min="0"
                                                step="1"
                                                disabled={!canEditItems}
                                                value={form.shippingCharge}
                                                onChange={(e) => updateField("shippingCharge",e.target.value)}
                                                className="w-28 text-right"
                                            />
                                        </div>
                                        <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex justify-between">
                                            <span className="font-semibold">Grand Total</span>
                                            <span className="text-lg font-bold">{formatMoney(grandTotal)}</span>
                                        </div>
                                        {grandTotal !== order.grandTotal && (
                                            <p className="text-xs text-stone-500 dark:text-stone-400">Was {formatMoney(order.grandTotal)}.</p>
                                        )}
                                        <InvoiceButton
                                            order={order}
                                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
                                        />
                                        {isDirty && order.status !== "CANCELLED" && (
                                            <p className="text-xs text-stone-500 dark:text-stone-400">The invoice shows the saved order. Save your changes first to include them.</p>
                                        )}
                                    </div>
                                </Card>

                                {!isFinal && (
                                    <Card title="Note for this change" icon={MessageSquare}>
                                        <div className="p-5">
                                            <Textarea
                                                rows={3}
                                                value={form.remark}
                                                onChange={(e) => updateField("remark",e.target.value)}
                                                placeholder="Optional: why the order changed. Saved in the timeline."
                                            />
                                        </div>
                                    </Card>
                                )}

                                <div className="sticky bottom-4">
                                    <div className="p-3 bg-white/95 dark:bg-stone-900/95 backdrop-blur rounded-2xl border border-stone-200 dark:border-stone-800 shadow-lg grid grid-cols-1 sm:grid-cols-3 gap-2">
                                        <button
                                            type="button"
                                            disabled={saving || isFinal || STATUS_STEP[order.status] >= STATUS_STEP.SHIPPED}
                                            onClick={() => setConfirmCancel(true)}
                                            title={STATUS_STEP[order.status] >= STATUS_STEP.SHIPPED ? "Shipped orders can't be cancelled" : "Cancel this order"}
                                            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900/50 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                                        >
                                            <Ban size={15} />
                                            Cancel Order
                                        </button>
                                        <button
                                            type="button"
                                            disabled={saving}
                                            onClick={handleClose}
                                            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-50"
                                        >
                                            <X size={15} />
                                            Close
                                        </button>
                                        <button
                                            type="button"
                                            disabled={saving || isFinal || !isDirty}
                                            onClick={handleSave}
                                            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-sm font-medium disabled:opacity-50"
                                        >
                                            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                                            Save
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <ConfirmDialog
                open={confirmCancel}
                title="Cancel this order?"
                message={`The order will be marked Cancelled and its items' stock put back. This can't be undone. ${isOnline && isPaid ? "The customer's payment is sent back through Razorpay." : isPaid ? "You pay the refund yourself, outside the store." : ""}`}
                confirmText="Cancel Order"
                danger
                loading={saving}
                onCancel={() => setConfirmCancel(false)}
                onConfirm={handleCancelOrder}
            />
        </>
    );
};

export default Update;
