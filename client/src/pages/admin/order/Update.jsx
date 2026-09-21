import React,{ useEffect,useMemo,useState } from "react";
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

const ORDER_STATUSES = [
    "PENDING",
    "CONFIRMED",
    "PROCESSING",
    "SHIPPED",
    "DELIVERED",
    "CANCELLED",
];

const PAYMENT_STATUSES = [
    "PENDING",
    "PAID",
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

        case "CONFIRMED":
            return "bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400";

        case "CANCELLED":
            return "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400";

        default:
            return "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400";
    }
};

const getPaymentStatusClasses = (status) => {
    switch (status) {
        case "PAID":
            return "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400";

        case "FAILED":
            return "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400";

        case "REFUNDED":
            return "bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400";

        default:
            return "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400";
    }
};

const formatStatus = (status = "") => {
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
            className={`bg-white dark:bg-stone-900 border border-stone-200/70 dark:border-stone-800 rounded-2xl shadow-sm ${className}`}
        >
            {(title || Icon) && (
                <div className="flex items-center gap-2 px-5 py-4 border-b border-stone-200/70 dark:border-stone-800">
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
                <label className="block mb-1.5 text-xs font-medium text-stone-600 dark:text-stone-400">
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
                className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-stone-400"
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

const StatusBadge = ({ status }) => {
    return (
        <span
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold ${getStatusClasses(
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
                <div className="h-full p-4 lg:p-6 animate-pulse">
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
                <h3 className="text-xs font-semibold text-stone-500 uppercase tracking-wide">
                    {title}
                </h3>

                <p className="mt-3 text-sm text-stone-400">
                    No address available
                </p>
            </div>
        );
    }

    return (
        <div>
            <div className="flex items-center gap-2">
                <MapPin size={15} className="text-stone-400" />

                <h3 className="text-xs font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wide">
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
                    <div className="mt-1 text-stone-500">{address.mobile}</div>
                )}
            </div>
        </div>
    );
};

/* --------------------------------------------------------------------------
| Main component
|-------------------------------------------------------------------------- */

const Update = ({
    orderId,
    onClose,
    onSaved,
    onDeleted,
    fetchOrder,
    updateOrder,
    deleteOrder,
    getProductByName,
}) => {
    const [order,setOrder] = useState(null);

    const [loading,setLoading] = useState(true);
    const [saving,setSaving] = useState(false);
    const [deleting,setDeleting] = useState(false);

    const [error,setError] = useState("");

    const [confirmDelete,setConfirmDelete] = useState(false);
    const [confirmCancel,setConfirmCancel] = useState(false);
    const [shippingAddress,setShippingAddress] = useState(false);

    const [form,setForm] = useState({
        status: "PENDING",
        paymentStatus: "PENDING",
        paymentMethod: "COD",
        discount: 0,
        shippingCharge: 0,
        tax: 0,
        notes: "",
        customerNotes: "",
        items: [],
    });
    const [productSuggestions,setProductSuggestions] = useState([]);
    const [productSearching,setProductSearching] = useState(false);
    const [productSearchOpen,setProductSearchOpen] = useState(false);
    const handleProductSearch = async (value,index,item) => {
           setForm((prev) => ({
                ...prev,
                items: prev.items.map((currentItem) =>
                    currentItem.id === item.id
                        ? {
                            ...currentItem,
                            productTitle: value,
                            productId: null,
                            variantId: null,
                        }
                        : currentItem
                ),
            }));

            if (value.trim().length < 2) {
                setProductSuggestions([]);
                setProductSearchOpen(false);
                return;
            }

            try {
                setProductSearching(true);
                setProductSearchOpen(true);

                const results = await getProductByName(value);
                debugger;
                setProductSuggestions(results.products || []);
            } catch (error) {
                console.error("Product search failed:",error);
                setProductSuggestions([]);
            } finally {
                setProductSearching(false);
            }
    }

    const ProductAutocomplete = ({
        value,
        products = [],
        onSelect,
    }) => {
        const [query,setQuery] = React.useState(value || "");
        const [open,setOpen] = React.useState(false);

        const filteredProducts = React.useMemo(() => {
            const search = query.trim().toLowerCase();

            if (!search) {
                return products.slice(0,10);
            }

            return products
                .filter((product) => {
                    const productName = product.title || product.name || "";

                    const productMatch = productName
                        .toLowerCase()
                        .includes(search);

                    const variantMatch = (product.variants || []).some((variant) =>
                        getVariantLabel(variant)
                            .toLowerCase()
                            .includes(search)
                    );

                    return productMatch || variantMatch;
                })
                .slice(0,10);
        },[products,query]);

        const getVariantLabel = (variant) => {
            if (variant.title) {
                return variant.title;
            }

            if (variant.name) {
                return variant.name;
            }

            if (variant.values) {
                return variant.values
                    .map((value) => value.value || value.name)
                    .filter(Boolean)
                    .join(" / ");
            }

            return "";
        };

        const handleSelect = (product,variant = null) => {
            const productTitle = product.title || product.name || "";

            setQuery(
                variant
                    ? `${productTitle} — ${getVariantLabel(variant)}`
                    : productTitle
            );

            setOpen(false);

            onSelect({
                product,
                variant,
            });
        };

        return (
            <div className="relative">
                <input
                    type="text"
                    value={query}
                    placeholder="Search product or variant..."
                    onChange={(e) => {
                        setQuery(e.target.value);
                        setOpen(true);
                    }}
                    onFocus={() => setOpen(true)}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-stone-400/20 focus:border-stone-400"
                />

                {open && filteredProducts.length > 0 && (
                    <>
                        <div
                            className="fixed inset-0 z-10"
                            onClick={() => setOpen(false)}
                        />

                        <div className="absolute left-0 right-0 top-full mt-2 z-20 overflow-hidden rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 shadow-xl shadow-black/10">
                            <div className="max-h-80 overflow-y-auto p-1.5">
                                {filteredProducts.map((product) => {
                                    const productName =
                                        product.title || product.name || "";

                                    const variants = product.variants || [];

                                    return (
                                        <div
                                            key={product.id}
                                            className="mb-1 last:mb-0"
                                        >
                                            {/* Parent Product */}
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleSelect(product)
                                                }
                                                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-stone-50 dark:hover:bg-stone-900 transition-colors"
                                            >
                                                <div className="w-9 h-9 shrink-0 rounded-lg bg-stone-100 dark:bg-stone-800 flex items-center justify-center">
                                                    <Package
                                                        size={17}
                                                        className="text-stone-500"
                                                    />
                                                </div>

                                                <div className="min-w-0 flex-1">
                                                    <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                                                        {productName}
                                                    </div>

                                                    <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                                        Product
                                                        {variants.length > 0 &&
                                                            ` • ${variants.length} variants`}
                                                    </div>
                                                </div>

                                                {variants.length === 0 && (
                                                    <span className="text-[10px] px-2 py-1 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-500">
                                                        No variants
                                                    </span>
                                                )}
                                            </button>

                                            {/* Variants */}
                                            {variants.length > 0 && (
                                                <div className="ml-5 pl-5 border-l border-stone-200 dark:border-stone-800">
                                                    {variants.map((variant) => {
                                                        const variantLabel =
                                                            getVariantLabel(
                                                                variant
                                                            );

                                                        return (
                                                            <button
                                                                key={variant.id}
                                                                type="button"
                                                                onClick={() =>
                                                                    handleSelect(
                                                                        product,
                                                                        variant
                                                                    )
                                                                }
                                                                className="relative w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left hover:bg-amber-50 dark:hover:bg-stone-900 transition-colors group"
                                                            >
                                                                {/* Tree connector */}
                                                                <span className="absolute -left-5 top-1/2 w-4 border-t border-stone-200 dark:border-stone-800" />

                                                                <div className="w-7 h-7 shrink-0 rounded-md bg-amber-50 dark:bg-stone-800 flex items-center justify-center">
                                                                    <Sparkles
                                                                        size={13}
                                                                        className="text-amber-600 dark:text-amber-400"
                                                                    />
                                                                </div>

                                                                <div className="min-w-0 flex-1">
                                                                    <div className="text-xs font-medium text-stone-800 dark:text-stone-200 truncate">
                                                                        {variantLabel ||
                                                                            "Variant"}
                                                                    </div>

                                                                    <div className="text-[10px] text-stone-400">
                                                                        Variant
                                                                    </div>
                                                                </div>

                                                                {variant.price !=
                                                                    null && (
                                                                        <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                                                                            ₹
                                                                            {Number(
                                                                                variant.price
                                                                            ).toLocaleString(
                                                                                "en-IN"
                                                                            )}
                                                                        </span>
                                                                    )}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="px-3 py-2 border-t border-stone-100 dark:border-stone-800 text-[10px] text-stone-400">
                                Select a product or choose a specific variant
                            </div>
                        </div>
                    </>
                )}
            </div>
        );
    };
    /* ------------------------------------------------------------------------
    | Load order
    |------------------------------------------------------------------------ */

    const loadOrder = async () => {
        try {
            setLoading(true);
            setError("");

            const data = await fetchOrder(orderId);

            if (!data) {
                throw new Error("Order not found.");
            }

            setOrder(data);
            setShippingAddress({
                name: data.fullName,
                addressLine1 : data.addressLine1,
                addressLine2 : data.addressLine2,
                city: data.city,
                state: data.state,
                postalCode: data.postalCode,
                country: data.country,
            })    
            setForm({
                status: data.status || "PENDING",
                paymentStatus: data.payment?.paymentStatus || data.payment?.status || "PENDING",
                paymentMethod: data.payment?.paymentMethod || "COD",
                discount: Number(data.discount || 0),
                shippingCharge: Number(data.shippingCharge || 0),
                tax: Number(data.tax || 0),
                notes: data.notes || "",
                customerNotes: data.customerNotes || "",
                items: (data.items || []).map((item) => ({
                    ...item,
                    id : item.variantId,
                    quantity: Number(item.quantity || 1),
                    unitPrice: Number(
                        item.unitPrice ?? item.price ?? item.product?.price ?? 0
                    ),
                })),
            });
        } catch (err) {
            console.error(err);
            setError(err.message || "Unable to load order.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (orderId) {
            loadOrder();
        }
    },[orderId]);

    /* ------------------------------------------------------------------------
    | Form helpers
    |------------------------------------------------------------------------ */

    const updateField = (field,value) => {
        setForm((prev) => ({
            ...prev,
            [field]: value,
        }));
    };

    const updateItem = (index,field,value) => {
        setForm((prev) => ({
            ...prev,
            items: prev.items.map((item,itemIndex) =>
                itemIndex === index
                    ? {
                        ...item,
                        [field]:
                            field === "quantity" || field === "unitPrice"
                                ? Number(value)
                                : value,
                    }
                    : item
            ),
        }));
    };

    const removeItem = (index) => {
        setForm((prev) => ({
            ...prev,
            items: prev.items.filter((_,itemIndex) => itemIndex !== index),
        }));
    };

    const changeQuantity = (index,amount) => {
        setForm((prev) => ({
            ...prev,
            items: prev.items.map((item,itemIndex) => {
                if (itemIndex !== index) return item;

                return {
                    ...item,
                    qty: Math.max(1,Number(item.qty || 1) + amount),
                };
            }),
        }));
    };

    /* ------------------------------------------------------------------------
    | Calculations
    |------------------------------------------------------------------------ */

    const subtotal = useMemo(() => {
        return form.items.reduce((total,item) => {
            return (
                total +
                Number(item.unitPrice || 0) * Number(item.quantity || 0)
            );
        },0);
    },[form.items]);

    const discount = Number(form.discount || 0);
    const shippingCharge = Number(form.shippingCharge || 0);
    const tax = Number(form.tax || 0);

    const taxableAmount = Math.max(0,subtotal - discount);

    const grandTotal = Math.max(
        0,
        taxableAmount + shippingCharge + tax
    );

    /* ------------------------------------------------------------------------
    | Save
    |------------------------------------------------------------------------ */

    const handleSave = async () => {
        try {
            setSaving(true);

            const payload = {
                status: form.status,

                payment: {
                    paymentStatus: form.paymentStatus,
                    paymentMethod: form.paymentMethod,
                },

                items: form.items.map((item) => ({
                    id: item.id,
                    productId: item.productId,
                    variantId: item.variantId,
                    quantity: Number(item.quantity),
                    unitPrice: Number(item.unitPrice),
                })),

                discount,
                shippingCharge,
                tax,

                subtotal,
                grandTotal,

                notes: form.notes,
                customerNotes: form.customerNotes,
            };

            const updatedOrder = await updateOrder(orderId,payload);

            setOrder(updatedOrder);

            if (onSaved) {
                onSaved(updatedOrder);
            }
        } catch (err) {
            console.error(err);
            setError(err.message || "Unable to save order.");
        } finally {
            setSaving(false);
        }
    };

    /* ------------------------------------------------------------------------
    | Cancel order
    |------------------------------------------------------------------------ */

    const handleCancelOrder = async () => {
        try {
            setSaving(true);

            const payload = {
                status: "CANCELLED",
            };

            const updatedOrder = await updateOrder(orderId,payload);

            setOrder(updatedOrder);

            setForm((prev) => ({
                ...prev,
                status: "CANCELLED",
            }));

            setConfirmCancel(false);

            if (onSaved) {
                onSaved(updatedOrder);
            }
        } catch (err) {
            console.error(err);
            setError(err.message || "Unable to cancel order.");
        } finally {
            setSaving(false);
        }
    };

    /* ------------------------------------------------------------------------
    | Delete order
    |------------------------------------------------------------------------ */

    const handleDelete = async () => {
        try {
            setDeleting(true);

            await deleteOrder(orderId);

            setConfirmDelete(false);

            if (onDeleted) {
                onDeleted();
            }
        } catch (err) {
            console.error(err);
            setError(err.message || "Unable to delete order.");
        } finally {
            setDeleting(false);
        }
    };

    /* ------------------------------------------------------------------------
    | Loading
    |------------------------------------------------------------------------ */

    if (loading) {
        return <OrderEditSkeleton />;
    }

    if (error && !order) {
        return <ErrorState message={error} onRetry={loadOrder} />;
    }

    if (!order) {
        return <ErrorState message="Order not found." onRetry={loadOrder} />;
    }

    /* ------------------------------------------------------------------------
    | Render
    |------------------------------------------------------------------------ */

    return (
        <>
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                <div className="w-full max-w-[1500px] max-h-[95vh] overflow-y-auto bg-white dark:bg-stone-950 rounded-2xl">
                    <div className="p-6 border-b border-stone-150 dark:border-stone-850 bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-101">
                        <h2 className="font-serif text-lg font-bold flex items-center gap-2">
                            <Sparkles className="w-5 h-5 text-gold-600" />
                            Update
                         </h2>
                    </div>
            {/* ------------------------------------------------------------------
      | Error notification
      |------------------------------------------------------------------ */}

            {error && (
                <div className="max-w-[1500px] mx-auto px-4 lg:px-6 pt-4">
                    <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-400 text-sm">
                        <AlertCircle size={17} />

                        <span className="flex-1">{error}</span>

                        <button
                            type="button"
                            onClick={() => setError("")}
                        >
                            <X size={16} />
                        </button>
                    </div>
                </div>
            )}

            <main className="flex-1 overflow-y-auto min-h-0">
                <div className="max-w-[1500px] mx-auto p-4 lg:p-6">
                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
                        {/* ==============================================================
          | LEFT COLUMN
          |============================================================== */}

                        <div className="xl:col-span-2 space-y-5">
                            {/* ----------------------------------------------------------
            | Order status / payment
            |---------------------------------------------------------- */}

                            {/* <Card title="Order & Payment" icon={Package}>
                                <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
                                    <Field label="Order Status">
                                        <Select
                                            value={form.status}
                                            onChange={(e) =>
                                                updateField("status",e.target.value)
                                            }
                                        >
                                            {ORDER_STATUSES.map((status) => (
                                                <option key={status} value={status}>
                                                    {formatStatus(status)}
                                                </option>
                                            ))}
                                        </Select>
                                    </Field>

                                    <Field label="Payment Method">
                                        <Select
                                            value={form.paymentMethod}
                                            onChange={(e) =>
                                                updateField("paymentMethod",e.target.value)
                                            }
                                        >
                                            {PAYMENT_METHODS.map((method) => (
                                                <option key={method} value={method}>
                                                    {formatStatus(method)}
                                                </option>
                                            ))}
                                        </Select>
                                    </Field>

                                    <Field label="Payment Status">
                                        <Select
                                            value={form.paymentStatus}
                                            onChange={(e) =>
                                                updateField("paymentStatus",e.target.value)
                                            }
                                        >
                                            {PAYMENT_STATUSES.map((status) => (
                                                <option key={status} value={status}>
                                                    {formatStatus(status)}
                                                </option>
                                            ))}
                                        </Select>
                                    </Field>

                                    <div className="flex items-end">
                                        <div className="w-full p-3 rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs text-stone-500">
                                                    Current payment
                                                </span>

                                                <span
                                                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${getPaymentStatusClasses(
                                                        form.paymentStatus
                                                    )}`}
                                                >
                                                    {formatStatus(form.paymentStatus)}
                                                </span>
                                            </div>

                                            <div className="mt-2 flex items-center gap-2 text-sm font-medium">
                                                <CreditCard size={15} className="text-stone-400" />
                                                {formatStatus(form.paymentMethod)}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </Card> */}

                            {/* ----------------------------------------------------------
            | Customer
            |---------------------------------------------------------- */}

                            <Card title="Customer Information" icon={User}>
                                <div className="p-5">
                                    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                                        <div className="w-12 h-12 rounded-full bg-stone-100 dark:bg-stone-800 flex items-center justify-center shrink-0">
                                            <User
                                                size={21}
                                                className="text-stone-500 dark:text-stone-400"
                                            />
                                        </div>

                                        <div className="min-w-0 flex-1">
                                            <h3 className="font-semibold text-stone-900 dark:text-stone-100">
                                                {order.user?.name ||
                                                    order.fullName ||
                                                            "Guest Customer"}
                                                        {(order.user?.role && (
                                                            <span className="text-xs text-green-950"><i>
                                                                {" "}{order.user?.role}
                                                            </i></span>
                                                        ))}
                                                    </h3>
                                                    

                                            <div className="flex flex-col sm:flex-row gap-1 sm:gap-4 mt-1 text-xs text-stone-500 dark:text-stone-400">
                                                {(order.user?.email ||
                                                    order.customer?.email) && (
                                                        <span>
                                                            {order.user?.email || order.customer?.email}
                                                        </span>
                                                    )}

                                                {(order.user?.mobile ||
                                                    order.customer?.mobile) && (
                                                        <span>
                                                            {order.user?.mobile ||
                                                                order.customer?.mobile}
                                                        </span>
                                                            )}
                                            
                                            </div>
                                        </div>

                                        {order.user?.id && (
                                            <span className="text-xs text-stone-400">
                                                ID: {order.user.id}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </Card>

                            {/* ----------------------------------------------------------
            | Addresses
            |---------------------------------------------------------- */}

                            <Card title="Billing & Shipping Address" icon={MapPin}>
                                <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <AddressBlock
                                        title="Shipping Address"
                                        address={
                                            shippingAddress
                                        }
                                    />
                                    <AddressBlock
                                        title="Billing Address"
                                        address={
                                            shippingAddress //TODO: implement billing address on checkout page.
                                        }
                                    />
                                </div>
                            </Card>

                            {/* ----------------------------------------------------------
            | Order Items
            |---------------------------------------------------------- */}

                            <Card title="Order Items" icon={ShoppingBag}>
                                <div className="p-3 sm:p-5">
                                    {form.items.length === 0 ? (
                                        <div className="py-12 text-center">
                                            <ShoppingBag
                                                size={30}
                                                className="mx-auto text-stone-300 dark:text-stone-700"
                                            />

                                            <p className="mt-3 text-sm text-stone-500">
                                                No items in this order.
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="space-y-3">
                                                        {form.items.map((item,index) => {
                                                            const image = item?.variant?.productMedia[0]?.media.url ? item?.variant?.productMedia[0]?.media.url : "";
                                            const lineTotal =
                                                    Number(item.unitPrice || 0) *
                                                    Number(item.qty || 0);

                                                const variantValues =
                                                    item.variant?.variantValues ||
                                                    item.variant?.values ||
                                                    [];

                                                return (
                                                    <div
                                                        key={item.id || index}
                                                        className="p-3 sm:p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-950/50"
                                                    >
                                                        <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr_auto] gap-4 items-center">
                                                            {/* Image */}
                                                            <div className="w-20 h-20 rounded-xl overflow-hidden bg-stone-100 dark:bg-stone-800 flex items-center justify-center">
                                                                {image ? (
                                                                    <img
                                                                        src={image}
                                                                        alt={
                                                                            item.productTitle ||
                                                                            item.title ||
                                                                            "Product"
                                                                        }
                                                                        className="w-full h-full object-cover"
                                                                    />
                                                                ) : (
                                                                    <Package
                                                                        size={24}
                                                                        className="text-stone-300 dark:text-stone-600"
                                                                    />
                                                                )}
                                                            </div>

                                                            {/* Product */}
                                                            <div className="min-w-0">
                                                                <div className="flex items-start justify-between gap-3">
                                                                    <div>
                                                                        <h3 className="font-medium text-sm text-stone-900 dark:text-stone-100">
                                                                            {item.productTitle ||
                                                                                item.title ||
                                                                               "" }
                                                                        </h3>
                                                                        {item.id == 0 ?
                                                                            <div className="relative">
                                                                             <input id={""} onChange={(e) => handleProductSearch(e.target.value,index,item)} type="text" className="w-full px-3 py-2 text-sm rounded-sm border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-800 dark:text-stone-100 outline-none focus:ring-2 focus:ring-stone-400/20 focus:border-stone-400 dark:focus:border-stone-500 transition" />
                                                                           
                                                                                {productSearchOpen && (
                                                                                    <div
                                                                                        className="absolute left-0 top-full z-50 mt-2 w-[520px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 shadow-xl"
                                                                                    >
                                                                                        {productSearching ? (
                                                                                            <div className="flex items-center gap-2 px-4 py-4 text-xs text-stone-500">
                                                                                                <Loader2 size={14} className="animate-spin" />
                                                                                                Searching products...
                                                                                            </div>
                                                                                        ) : productSuggestions.length === 0 ? (
                                                                                            <div className="px-4 py-4 text-xs text-stone-500">
                                                                                                No products found
                                                                                            </div>
                                                                                        ) : (
                                                                                            <div className="max-h-80 overflow-y-auto p-1.5">
                                                                                                {productSuggestions.map((product) => (
                                                                                                    <div key={product.id}>
                                                                                                        {/* Parent product */}
                                                                                                        <button
                                                                                                            type="button"
                                                                                                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-stone-50 dark:hover:bg-stone-900"
                                                                                                            onClick={() => {
                                                                                                                setForm((prev) => ({
                                                                                                                    ...prev,
                                                                                                                    items: prev.items.map(
                                                                                                                        (currentItem) =>
                                                                                                                            currentItem.id === item.id
                                                                                                                                ? {
                                                                                                                                    ...currentItem,
                                                                                                                                    productId:
                                                                                                                                        product.id,
                                                                                                                                    productTitle:
                                                                                                                                        product.title,
                                                                                                                                    variantId: null,
                                                                                                                                    variantTitle: null,
                                                                                                                                    unitPrice:
                                                                                                                                        product.discountedPrice ??
                                                                                                                                        product.price ??
                                                                                                                                        0,
                                                                                                                                    quantity:
                                                                                                                                        currentItem.quantity ||
                                                                                                                                        1,
                                                                                                                                }
                                                                                                                                : currentItem
                                                                                                                    ),
                                                                                                                }));

                                                                                                                setProductSearchOpen(false);
                                                                                                            }}
                                                                                                        >
                                                                                                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-stone-100 dark:bg-stone-800">
                                                                                                                <Package
                                                                                                                    size={16}
                                                                                                                    className="text-stone-500"
                                                                                                                />
                                                                                                            </div>

                                                                                                            <div className="min-w-0 flex-1">
                                                                                                                <div className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                                                                                                                    {product.title}
                                                                                                                </div>

                                                                                                                <div className="text-[10px] text-stone-500">
                                                                                                                    Product
                                                                                                                    {product.variants?.length
                                                                                                                        ? ` • ${product.variants.length} variants`
                                                                                                                        : ""}
                                                                                                                </div>
                                                                                                            </div>

                                                                                                            {product.price != null && (
                                                                                                                <span className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                                                                                                                    ₹
                                                                                                                    {Number(product.price).toLocaleString(
                                                                                                                        "en-IN"
                                                                                                                    )}
                                                                                                                </span>
                                                                                                            )}
                                                                                                        </button>

                                                                                                        {/* Variants */}
                                                                                                        {product.variants?.length > 0 && (
                                                                                                            <div className="ml-5 border-l border-stone-200 pl-4 dark:border-stone-800">
                                                                                                                {product.variants.map((variant) => (
                                                                                                                    <button
                                                                                                                        key={variant.id}
                                                                                                                        type="button"
                                                                                                                        className="relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-stone-50 dark:hover:bg-stone-900"
                                                                                                                        onClick={() => {
                                                                                                                            setForm((prev) => ({
                                                                                                                                ...prev,
                                                                                                                                items: prev.items.map(
                                                                                                                                    (currentItem) =>
                                                                                                                                        currentItem.id ===
                                                                                                                                            item.id
                                                                                                                                            ? {
                                                                                                                                                ...currentItem,
                                                                                                                                                productId:
                                                                                                                                                    product.id,
                                                                                                                                                productTitle:
                                                                                                                                                    product.title,
                                                                                                                                                variantId:
                                                                                                                                                    variant.id,
                                                                                                                                                variantTitle:
                                                                                                                                                    variant.title,
                                                                                                                                                unitPrice:
                                                                                                                                                    variant.discountedPrice ??
                                                                                                                                                    variant.price ??
                                                                                                                                                    0,
                                                                                                                                                quantity:
                                                                                                                                                    currentItem.quantity ||
                                                                                                                                                    1,
                                                                                                                                            }
                                                                                                                                            : currentItem
                                                                                                                                ),
                                                                                                                            }));

                                                                                                                            setProductSearchOpen(false);
                                                                                                                        }}
                                                                                                                    >
                                                                                                                        <span className="absolute -left-4 top-1/2 w-4 border-t border-stone-200 dark:border-stone-800" />

                                                                                                                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-amber-50 dark:bg-stone-800">
                                                                                                                            <Sparkles
                                                                                                                                size={13}
                                                                                                                                className="text-amber-600 dark:text-amber-400"
                                                                                                                            />
                                                                                                                        </div>

                                                                                                                        <div className="min-w-0 flex-1">
                                                                                                                            <div className="truncate text-xs font-medium text-stone-800 dark:text-stone-200">
                                                                                                                                {variant.title}
                                                                                                                            </div>

                                                                                                                            <div className="text-[10px] text-stone-400">
                                                                                                                                Variant
                                                                                                                            </div>
                                                                                                                        </div>

                                                                                                                        {variant.price != null && (
                                                                                                                            <span className="text-xs font-medium text-stone-600 dark:text-stone-300">
                                                                                                                                ₹
                                                                                                                                {Number(
                                                                                                                                    variant.price
                                                                                                                                ).toLocaleString("en-IN")}
                                                                                                                            </span>
                                                                                                                        )}
                                                                                                                    </button>
                                                                                                                ))}
                                                                                                            </div>
                                                                                                        )}
                                                                                                    </div>
                                                                                                ))}
                                                                                            </div>
                                                                                        )}
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                            : ""}
                                                                        {item.variant && (
                                                                            <div className="flex flex-wrap gap-1.5 mt-2">
                                                                                {variantValues.map(
                                                                                    (variantValue,variantIndex) => {
                                                                                        const value =
                                                                                            variantValue.value ||
                                                                                            variantValue;
                                                                                        const type =
                                                                                            value?.variantType?.name ||
                                                                                            variantValue.variantType?.name;

                                                                                        const name =
                                                                                            value?.name ||
                                                                                            value?.value ||
                                                                                            variantValue.name ||
                                                                                            variantValue.value;

                                                                                        return (
                                                                                            <span
                                                                                                key={variantIndex}
                                                                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-[11px] text-stone-600 dark:text-stone-400"
                                                                                            >
                                                                                                {type && (
                                                                                                    <span className="font-medium">
                                                                                                        {type}:
                                                                                                    </span>
                                                                                                )}

                                                                                                {name}
                                                                                            </span>
                                                                                        );
                                                                                    }
                                                                                )}
                                                                            </div>
                                                                        )}

                                                                        {item.variant?.sku && (
                                                                            <div className="mt-2 text-[11px] text-stone-400">
                                                                                SKU: {item.variant.sku}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>

                                                                {/* Mobile quantity */}
                                                                <div className="flex lg:hidden items-center justify-between mt-4 gap-3">
                                                                    <div className="flex items-center border border-stone-200 dark:border-stone-700 rounded-lg overflow-hidden">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                changeQuantity(index,-1)
                                                                            }
                                                                            className="w-8 h-8 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800"
                                                                        >
                                                                            <Minus size={13} />
                                                                        </button>

                                                                        <input
                                                                            type="number"
                                                                            min="1"
                                                                            value={item.qty}
                                                                            onChange={(e) =>
                                                                                updateItem(
                                                                                    index,
                                                                                    "quantity",
                                                                                    Math.max(
                                                                                        1,
                                                                                        Number(e.target.value)
                                                                                    )
                                                                                )
                                                                            }
                                                                            className="w-12 h-8 text-center text-xs bg-white dark:bg-stone-900 border-x border-stone-200 dark:border-stone-700 outline-none"
                                                                        />

                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                changeQuantity(index,1)
                                                                            }
                                                                            className="w-8 h-8 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800"
                                                                        >
                                                                            <Plus size={13} />
                                                                        </button>
                                                                    </div>

                                                                    <span className="font-semibold text-sm">
                                                                        {formatMoney(lineTotal)}
                                                                    </span>
                                                                </div>
                                                            </div>

                                                            {/* Desktop editable values */}
                                                            <div className="hidden lg:flex items-center gap-3">
                                                                <div>
                                                                    <label className="block mb-1 text-[10px] text-stone-400">
                                                                        Quantity
                                                                    </label>

                                                                    <div className="flex items-center border border-stone-200 dark:border-stone-700 rounded-lg overflow-hidden">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                changeQuantity(index,-1)
                                                                            }
                                                                            className="w-8 h-8 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800"
                                                                        >
                                                                            <Minus size={13} />
                                                                        </button>

                                                                        <input
                                                                            type="number"
                                                                            min="1"
                                                                            value={item.qty}
                                                                            onChange={(e) =>
                                                                                updateItem(
                                                                                    index,
                                                                                    "quantity",
                                                                                    Math.max(
                                                                                        1,
                                                                                        Number(e.target.value)
                                                                                    )
                                                                                )
                                                                            }
                                                                            className="w-12 h-8 text-center text-xs bg-white dark:bg-stone-900 border-x border-stone-200 dark:border-stone-700 outline-none"
                                                                        />

                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                changeQuantity(index,1)
                                                                            }
                                                                            className="w-8 h-8 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800"
                                                                        >
                                                                            <Plus size={13} />
                                                                        </button>
                                                                    </div>
                                                                </div>

                                                                <Field label="Unit Price">
                                                                    <Input
                                                                        disabled={item.id == 0 ? true : false}
                                                                        readonly ={item.id == 0 ? true : false }
                                                                        type="number"
                                                                        min="0"
                                                                        step="0.01"
                                                                        value={item.unitPrice}
                                                                        onChange={(e) =>
                                                                            updateItem(
                                                                                index,
                                                                                "unitPrice",
                                                                                e.target.value
                                                                            )
                                                                        }
                                                                        className="w-28"
                                                                    />
                                                                </Field>

                                                                <div className="text-right min-w-24">
                                                                    <div className="text-[10px] text-stone-400 mb-1">
                                                                        Total
                                                                    </div>

                                                                    <div className="font-semibold text-sm">
                                                                        {formatMoney(lineTotal)}
                                                                    </div>
                                                                </div>

                                                                <button
                                                                    type="button"
                                                                    onClick={() => removeItem(index)}
                                                                    className="w-8 h-8 flex items-center justify-center rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                                                                    title="Remove item"
                                                                >
                                                                    <Trash2 size={15} />
                                                                </button>
                                                            </div>
                                                        </div>

                                                        {/* Mobile price / remove */}
                                                        <div className="flex lg:hidden items-end gap-3 mt-3 pt-3 border-t border-stone-200 dark:border-stone-800">
                                                            <Field label="Unit Price" className="flex-1">
                                                                <Input
                                                                    type="number"
                                                                    min="0"
                                                                    step="0.01"
                                                                    value={item.unitPrice}
                                                                    onChange={(e) =>
                                                                        updateItem(
                                                                            index,
                                                                            "unitPrice",
                                                                            e.target.value
                                                                        )
                                                                    }
                                                                />
                                                            </Field>

                                                            <button
                                                                type="button"
                                                                onClick={() => removeItem(index)}
                                                                className="h-9 px-3 flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 text-xs"
                                                            >
                                                                <Trash2 size={14} />
                                                                Remove
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {/* Optional add item action */}
                                            <button
                                                type="button"
                                                className="mt-4 inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-900"
                                                onClick={() => {
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        items: [
                                                            ...(prev.items || []),
                                                            {
                                                                id: 0,
                                                                productTitle: "",
                                                                qty: 1,
                                                                unitPrice: 0,
                                                                discount: 0,
                                                            },
                                                        ],
                                                    }));
                                                }}
                                            >
                                                <Plus size={15} />
                                                Add Item
                                            </button>
                                </div>
                            </Card>

                            {/* ----------------------------------------------------------
            | Notes
            |---------------------------------------------------------- */}

                            <Card title="Notes" icon={MessageSquare}>
                                <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
                                    <Field label="Internal Order Notes">
                                        <Textarea
                                            rows={5}
                                            value={form.notes}
                                            onChange={(e) =>
                                                updateField("notes",e.target.value)
                                            }
                                            placeholder="Add internal notes about this order..."
                                        />
                                    </Field>

                                    <Field label="Customer Notes">
                                        <Textarea
                                            rows={5}
                                            value={form.customerNotes}
                                            onChange={(e) =>
                                                updateField("customerNotes",e.target.value)
                                            }
                                            placeholder="Notes provided by the customer..."
                                        />
                                    </Field>
                                </div>
                            </Card>

                            {/* ----------------------------------------------------------
            | Timeline
            |---------------------------------------------------------- */}

                            <Card title="Order Timeline" icon={History}>
                                <div className="p-5">
                                    {order.history?.length ? (
                                        <div className="relative">
                                            <div className="absolute left-[7px] top-2 bottom-2 w-px bg-stone-200 dark:bg-stone-800" />

                                            <div className="space-y-6">
                                                {order.history.map((entry,index) => (
                                                    <div
                                                        key={entry.id || index}
                                                        className="relative flex gap-4"
                                                    >
                                                        <div className="relative z-10 w-4 h-4 mt-1 rounded-full border-2 border-white dark:border-stone-900 bg-stone-400 dark:bg-stone-500 shrink-0" />

                                                        <div className="flex-1 min-w-0">
                                                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                                                                <div className="text-sm font-medium">
                                                                    {entry.title ||
                                                                        entry.action ||
                                                                        formatStatus(
                                                                            entry.status || "Updated"
                                                                        )}
                                                                </div>

                                                                <div className="text-[11px] text-stone-400">
                                                                    {formatDate(
                                                                        entry.createdAt ||
                                                                        entry.timestamp
                                                                    )}
                                                                </div>
                                                            </div>

                                                            {entry.description && (
                                                                <p className="mt-1 text-xs leading-5 text-stone-500 dark:text-stone-400">
                                                                    {entry.description}
                                                                </p>
                                                            )}

                                                            {entry.user?.name && (
                                                                <div className="mt-1 text-[11px] text-stone-400">
                                                                    By {entry.user.name}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="py-8 text-center text-sm text-stone-400">
                                            <Clock3
                                                size={24}
                                                className="mx-auto mb-2 text-stone-300 dark:text-stone-700"
                                            />
                                            No order history available.
                                        </div>
                                    )}
                                </div>
                            </Card>
                        </div>

                        {/* ==============================================================
          | RIGHT COLUMN
          |============================================================== */}

                                <div className="space-y-5">
                                    {/* ----------------------------------------------------------
            | Quick information
            |---------------------------------------------------------- */}

                                    <Card title="Order Information" icon={FileText}>
                                        <div className="p-5 space-y-3">
                                            <div className="flex justify-between gap-4 text-xs">
                                                <span className="text-stone-500">
                                                    Order ID
                                                </span>

                                                <span className="font-medium truncate">
                                                    {order.id}
                                                </span>
                                            </div>

                                            <div className="flex justify-between gap-4 text-xs">
                                                <span className="text-stone-500">
                                                    Order Number
                                                </span>

                                                <span className="font-medium">
                                                    #{order.orderNumber || "-"}
                                                </span>
                                            </div>

                                            <div className="flex justify-between gap-4 text-xs">
                                                <span className="text-stone-500">
                                                    Created
                                                </span>

                                                <span className="font-medium">
                                                    {formatDate(order.createdAt)}
                                                </span>
                                            </div>

                                            <div className="flex justify-between gap-4 text-xs">
                                                <span className="text-stone-500">
                                                    Last Updated
                                                </span>

                                                <span className="font-medium">
                                                    {formatDate(order.updatedAt)}
                                                </span>
                                            </div>
                                        </div>
                                    </Card>
                            {/* ----------------------------------------------------------
            | Status control
            |---------------------------------------------------------- */}

                            <Card title="Status Control" icon={CheckCircle2}>
                                <div className="p-5">
                                    <Field label="Update Order Status">
                                        <Select
                                            value={form.status}
                                            onChange={(e) =>
                                                updateField("status",e.target.value)
                                            }
                                        >
                                            {ORDER_STATUSES.map((status) => (
                                                <option key={status} value={status}>
                                                    {formatStatus(status)}
                                                </option>
                                            ))}
                                        </Select>
                                    </Field>

                                    <div className="mt-4 grid grid-cols-2 gap-2">
                                        {[
                                            ["CONFIRMED","Confirm",Check],
                                            ["PROCESSING","Process",RefreshCw],
                                            ["SHIPPED","Ship",Truck],
                                            ["DELIVERED","Deliver",CheckCircle2],
                                        ].map(([status,label,Icon]) => (
                                            <button
                                                key={status}
                                                type="button"
                                                onClick={() => updateField("status",status)}
                                                className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs border transition ${form.status === status
                                                    ? "border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900"
                                                    : "border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800"
                                                    }`}
                                            >
                                                <Icon size={13} />
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                    </Card>
                                    <Card title="Payment Status" icon={CheckCircle2}>
                                        <div className="p-5">
                                            <Field label="Update Order Status">
                                                <Select
                                                    value={form.status}
                                                    onChange={(e) =>
                                                        updateField("status",e.target.value)
                                                    }
                                                >
                                                    {ORDER_STATUSES.map((status) => (
                                                        <option key={status} value={status}>
                                                            {formatStatus(status)}
                                                        </option>
                                                    ))}
                                                </Select>
                                            </Field>

                                            <div className="mt-4 grid grid-cols-2 gap-2">
                                                {[
                                                    ["CONFIRMED","Confirm",Check],
                                                    ["PROCESSING","Process",RefreshCw],
                                                    ["SHIPPED","Ship",Truck],
                                                    ["DELIVERED","Deliver",CheckCircle2],
                                                ].map(([status,label,Icon]) => (
                                                    <button
                                                        key={status}
                                                        type="button"
                                                        onClick={() => updateField("status",status)}
                                                        className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs border transition ${form.status === status
                                                            ? "border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900"
                                                            : "border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800"
                                                            }`}
                                                    >
                                                        <Icon size={13} />
                                                        {label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </Card>

                            {/* ----------------------------------------------------------
            | Payment information
            |---------------------------------------------------------- */}

                            <Card title="Payment Information" icon={CreditCard}>
                                <div className="p-5 space-y-4">
                                    <div className="flex justify-between items-center">
                                        <span className="text-xs text-stone-500">
                                            Payment Method
                                        </span>

                                        <span className="text-sm font-medium">
                                            {formatStatus(form.paymentMethod)}
                                        </span>
                                    </div>

                                    <div className="flex justify-between items-center">
                                        <span className="text-xs text-stone-500">
                                            Payment Status
                                        </span>

                                        <span
                                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${getPaymentStatusClasses(
                                                form.paymentStatus
                                            )}`}
                                        >
                                            {formatStatus(form.paymentStatus)}
                                        </span>
                                    </div>

                                    <div className="flex justify-between items-center">
                                        <span className="text-xs text-stone-500">
                                            Transaction ID
                                        </span>

                                        <span className="text-xs font-medium text-stone-700 dark:text-stone-300 max-w-[180px] truncate">
                                            {order.payment?.transactionId ||
                                                order.payment?.transaction_id ||
                                                "-"}
                                        </span>
                                    </div>

                                    <div className="flex justify-between items-center">
                                        <span className="text-xs text-stone-500">
                                            Paid At
                                        </span>

                                        <span className="text-xs text-stone-700 dark:text-stone-300">
                                            {formatDate(order.payment?.paidAt)}
                                        </span>
                                    </div>

                                    {form.paymentMethod === "COD" && (
                                        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-900/40">
                                            <div className="flex gap-2">
                                                <CircleDollarSign
                                                    size={16}
                                                    className="text-amber-600 dark:text-amber-400 mt-0.5"
                                                />

                                                <div>
                                                    <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                                                        Cash on Delivery
                                                    </div>

                                                    <p className="mt-1 text-[11px] leading-5 text-amber-700/80 dark:text-amber-400/80">
                                                        Payment is expected when the order is delivered.
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </Card>

                            {/* ----------------------------------------------------------
            | Order totals
            |---------------------------------------------------------- */}

                            <Card title="Order Summary" icon={FileText}>
                                <div className="p-5">
                                    <div className="space-y-3 text-sm">
                                        <div className="flex justify-between">
                                            <span className="text-stone-500">
                                                Subtotal
                                            </span>

                                            <span className="font-medium">
                                                {formatMoney(subtotal)}
                                            </span>
                                        </div>

                                        <div className="flex items-center justify-between gap-4">
                                            <span className="text-stone-500">
                                                Discount
                                            </span>

                                            <div className="flex items-center gap-2">
                                                <span className="text-stone-400">−</span>

                                                <Input
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    value={form.discount}
                                                    onChange={(e) =>
                                                        updateField(
                                                            "discount",
                                                            e.target.value
                                                        )
                                                    }
                                                    className="w-28 text-right"
                                                />
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-4">
                                            <span className="text-stone-500">
                                                Shipping
                                            </span>

                                            <Input
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                value={form.shippingCharge}
                                                onChange={(e) =>
                                                    updateField(
                                                        "shippingCharge",
                                                        e.target.value
                                                    )
                                                }
                                                className="w-28 text-right"
                                            />
                                        </div>

                                        <div className="flex items-center justify-between gap-4">
                                            <span className="text-stone-500">
                                                Tax
                                            </span>

                                            <Input
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                value={form.tax}
                                                onChange={(e) =>
                                                    updateField("tax",e.target.value)
                                                }
                                                className="w-28 text-right"
                                            />
                                        </div>

                                        <div className="pt-3 border-t border-stone-200 dark:border-stone-800">
                                            <div className="flex justify-between">
                                                <span className="font-semibold">
                                                    Grand Total
                                                </span>

                                                <span className="text-lg font-bold">
                                                    {formatMoney(grandTotal)}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </Card>

                            

                            {/* ----------------------------------------------------------
            | Save / Cancel
            |---------------------------------------------------------- */}

                            <div className="sticky bottom-4">
                                <div className="p-3 bg-white/95 dark:bg-stone-900/95 backdrop-blur rounded-2xl border border-stone-200 dark:border-stone-800 shadow-lg">
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                        <button
                                            type="button"
                                            disabled={saving || deleting || form.status === "CANCELLED"}
                                            onClick={() => setConfirmCancel(true)}
                                            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900/50 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                                        >
                                            <Ban size={15} />
                                            Cancel Order
                                        </button>

                                        <button
                                            type="button"
                                            disabled={saving || deleting}
                                            onClick={() => setConfirmDelete(true)}
                                            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900/50 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                                        >
                                            <Trash2 size={15} />
                                            Delete
                                        </button>

                                        <button
                                            type="button"
                                            disabled={saving || deleting}
                                            onClick={onClose}
                                            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-50"
                                        >
                                            <X size={15} />
                                            Close
                                        </button>

                                        <button
                                            type="button"
                                            disabled={saving || deleting}
                                            onClick={handleSave}
                                            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-sm font-medium disabled:opacity-50"
                                        >
                                            {saving ? (
                                                <Loader2
                                                    size={15}
                                                    className="animate-spin"
                                                />
                                            ) : (
                                                <Check size={15} />
                                            )}

                                            Save
                                        </button>
                                    </div>
                                </div>
                            </div>
                                </div>

                            
                    </div>
                </div>
            </main>

            <ConfirmDialog
                open={confirmCancel}
                title="Cancel this order?"
                message="This will change the order status to Cancelled. You can still edit other order details afterward."
                confirmText="Cancel Order"
                danger
                loading={saving}
                onCancel={() => setConfirmCancel(false)}
                onConfirm={handleCancelOrder}
            />

            <ConfirmDialog
                open={confirmDelete}
                title="Delete this order?"
                message="This action cannot be undone. The order will be permanently deleted."
                confirmText="Delete Order"
                danger
                loading={deleting}
                onCancel={() => setConfirmDelete(false)}
                onConfirm={handleDelete}
                    />
                    </div>
                    </div>
        </>
    );
};

export default Update;
