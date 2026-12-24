import { can } from "../../../helpers/access.js";
import { useEffect,useState } from "react";
import { photo } from "../../../utils/photo.js";
import {
    X,
    Mail,
    Phone,
    Ban,
    CheckCircle2,
    Loader2,
    History,
    ShoppingBag,
    MapPin,
    Heart,
    ShoppingCart,
    Ticket,
    UserPlus,
    RefreshCw,
    XCircle,
    Package,
    AlertCircle,
} from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as customerService from "../../../services/admin/customerService.js";
import Update,{ StatusBadge,formatStatus,getPaymentStatusClasses } from "../order/Update.jsx";
import { formatMoney,formatDate,formatDateTime } from "./format.js";
import { Avatar } from "../../../components/Avatar.jsx";
import { PhotoButtons } from "../../../components/PhotoButtons.jsx";
import { smallButton } from "../notifications/styles.js";

const ACTIVITY_TYPES = {
    ACCOUNT: { label: "Account",icon: UserPlus,color: "bg-stone-500" },
    ORDER: { label: "Orders",icon: ShoppingBag,color: "bg-gold-600" },
    STATUS: { label: "Order updates",icon: RefreshCw,color: "bg-blue-500" },
    CANCEL: { label: "Cancellations",icon: XCircle,color: "bg-red-500" },
    ADDRESS: { label: "Addresses",icon: MapPin,color: "bg-purple-500" },
    COUPON: { label: "Coupons",icon: Ticket,color: "bg-emerald-500" },
    WISHLIST: { label: "Wishlist",icon: Heart,color: "bg-pink-500" },
};

const Stat = ({ label,value,hint }) => (
    <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-100 dark:border-stone-800">
        <div className="text-xs font-semibold text-stone-500 dark:text-stone-400">{label}</div>
        <div className="mt-1 text-base font-bold text-stone-900 dark:text-stone-100">{value}</div>
        {hint && <div className="text-xs text-stone-500 dark:text-stone-400">{hint}</div>}
    </div>
);

const Empty = ({ children }) => (
    <div className="py-10 text-center text-sm text-stone-500 dark:text-stone-400">{children}</div>
);

const ProductLine = ({ variant,right }) => (
    <div className="flex items-center gap-3 p-3 rounded-xl border border-stone-100 dark:border-stone-800">
        <div className="w-12 h-12 rounded-lg overflow-hidden bg-stone-100 dark:bg-stone-800 flex items-center justify-center shrink-0">
            {variant?.image ? (
                <img src={photo(variant.image, 240)} alt={variant.productTitle} className="w-full h-full object-cover" />
            ) : (
                <Package className="w-5 h-5 text-stone-300" />
            )}
        </div>
        <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
                {variant?.productTitle ?? "Removed product"}
            </div>
            <div className="text-xs text-stone-500 dark:text-stone-400">
                {variant?.sku}
                {variant?.attributes?.length ? ` • ${variant.attributes.join(", ")}` : ""}
                {variant && (variant.deletedAt || !variant.isEnabled) && " • no longer sold"}
                {variant && !variant.deletedAt && variant.isEnabled && variant.qty < 1 && " • out of stock"}
            </div>
        </div>
        <div className="text-right text-xs">{right}</div>
    </div>
);

const CustomerDetail = ({ customerId,onClose,onChanged }) => {
    const { currentUser,refreshUser,addNotification,getAdminOrder,updateAdminOrder,getProductByName } = useApp();
    const [customer,setCustomer] = useState(null);
    const [loading,setLoading] = useState(true);
    const [error,setError] = useState("");
    const [tab,setTab] = useState("activity");
    const [activityType,setActivityType] = useState("");
    const [confirmBlock,setConfirmBlock] = useState(false);
    const [saving,setSaving] = useState(false);
    const [orderId,setOrderId] = useState(null);

    const load = async () => {
        try {
            setLoading(true);
            setError("");
            const response = await customerService.getCustomer(customerId);
            setCustomer(response.data.data);
        } catch (err) {
            setError(err.response?.data?.message || "Unable to load this customer.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
    },[customerId]);

    // Close on Escape (unless the order editor is open on top).
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === "Escape" && !orderId && !confirmBlock) onClose();
        };
        window.addEventListener("keydown",onKey);
        return () => window.removeEventListener("keydown",onKey);
    },[orderId,confirmBlock,onClose]);

    const toggleBlocked = async () => {
        try {
            setSaving(true);
            const response = await customerService.setCustomerStatus(customer.id,!customer.isEnabled);
            setCustomer((prev) => ({ ...prev,isEnabled: response.data.data.isEnabled }));
            addNotification("success",response.data.message);
            setConfirmBlock(false);
            onChanged?.();
        } catch (err) {
            addNotification("error",err.response?.data?.message || "Unable to change this account.");
        } finally {
            setSaving(false);
        }
    };

    const changePhoto = async (file) => {
        const response = await (file ? customerService.uploadPhoto(customer.id,file) : customerService.removePhoto(customer.id));
        setCustomer((prev) => ({ ...prev,photo: response.data.data.photo }));
        addNotification("success",response.data.message);
        if (isSelf) refreshUser();
        onChanged?.();
    };

    const canOrders = can(currentUser, "orders");
    const isSelf = customer && Number(currentUser?.id) === customer.id;
    const activity = (customer?.activity ?? []).filter((entry) => !activityType || entry.type === activityType);
    const activityCounts = {};
    for (const entry of customer?.activity ?? []) {
        activityCounts[entry.type] = (activityCounts[entry.type] ?? 0) + 1;
    }

    const tabs = customer
        ? [
            ["activity","Activity Log",History,customer.activity.length],
            ["orders","Orders",ShoppingBag,customer.orders.length],
            ["addresses","Addresses",MapPin,customer.addresses.length],
            ["cart","Cart & Wishlist",ShoppingCart,customer.cart.items.length + customer.wishlist.length],
            ["coupons","Coupons",Ticket,customer.coupons.used.length + customer.coupons.assigned.length],
        ]
        : [];

    return (
        <>
            <div className="fixed inset-0 z-40 bg-black/40 flex justify-end" onClick={onClose}>
                <aside
                    className="w-full max-w-3xl h-full overflow-y-auto bg-white dark:bg-stone-950 shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                    aria-label="Customer log"
                >
                    {loading && !customer ? (
                        <div className="h-full flex items-center justify-center text-stone-500 dark:text-stone-400 gap-2">
                            <Loader2 className="w-5 h-5 animate-spin" /> Loading customer...
                        </div>
                    ) : !customer ? (
                        <div className="p-8 text-center">
                            <AlertCircle className="w-6 h-6 mx-auto text-red-500" />
                            <p className="mt-2 text-sm text-red-600">{error}</p>
                            <div className="mt-4 flex justify-center gap-2">
                                <button type="button" onClick={load} className="px-4 py-2 rounded-xl bg-stone-900 text-white text-sm">Try again</button>
                                <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-stone-200 text-sm">Close</button>
                            </div>
                        </div>
                    ) : (
                        <>
                            {/* Header */}
                            <div className="sticky top-0 z-10 bg-stone-50 dark:bg-stone-950 border-b border-stone-100 dark:border-stone-800 p-5">
                                <div className="flex items-start gap-4">
                                    <Avatar photo={customer.photo} className="w-14 h-14" />
                                    <div className="min-w-0 flex-1">
                                        <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-white flex items-center gap-2 flex-wrap capitalize">
                                            {customer.name}
                                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold font-sans ${customer.isEnabled
                                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                                                : "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                                                }`}>
                                                {customer.isEnabled ? "Active" : "Blocked"}
                                            </span>
                                            {customer.role !== "CUSTOMER" && (
                                                <span className="px-2 py-0.5 rounded-full bg-stone-200 dark:bg-stone-800 text-xs font-sans text-stone-700 dark:text-stone-200">{customer.role === "ADMIN" ? "Owner" : "Staff"}</span>
                                            )}
                                        </h2>
                                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                                            <a href={`mailto:${customer.email}`} className="flex items-center gap-1 hover:text-gold-700"><Mail className="w-3 h-3" />{customer.email}</a>
                                            {customer.mobile && <a href={`tel:${customer.mobile}`} className="flex items-center gap-1 hover:text-gold-700"><Phone className="w-3 h-3" />{customer.mobile}</a>}
                                            <span>Joined {formatDate(customer.createdAt)}</span>
                                            <span>ID {customer.id}</span>
                                        </div>
                                        <div className="mt-3"><PhotoButtons hasPhoto={Boolean(customer.photo)} onUpload={changePhoto} onRemove={() => changePhoto(null)} className={smallButton} /></div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            disabled={isSelf}
                                            title={isSelf ? "You can't block your own account" : undefined}
                                            onClick={() => setConfirmBlock(true)}
                                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border disabled:opacity-40 ${customer.isEnabled
                                                ? "border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-900/20"
                                                : "border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900/50"
                                                }`}
                                        >
                                            {customer.isEnabled ? <Ban className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                            {customer.isEnabled ? "Block" : "Unblock"}
                                        </button>
                                        <button type="button" onClick={onClose} title="Close" className="p-2 rounded-full hover:bg-stone-200 dark:hover:bg-stone-800">
                                            <X className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>

                                <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    <Stat label="Orders" value={customer.stats.orders} hint={customer.stats.allOrders > customer.stats.orders ? `+${customer.stats.allOrders - customer.stats.orders} cancelled` : null} />
                                    <Stat label="Spent" value={formatMoney(customer.stats.spent)} hint={customer.stats.orders ? `Avg. ${formatMoney(customer.stats.averageOrder)}` : null} />
                                    <Stat label="Last order" value={customer.stats.lastOrderAt ? formatDate(customer.stats.lastOrderAt) : "Never"} />
                                    <Stat label="In cart" value={customer.stats.cartItems} hint={customer.stats.cartItems ? formatMoney(customer.stats.cartValue) : null} />
                                </div>

                                <div className="mt-4 flex gap-1 overflow-x-auto">
                                    {tabs.map(([key,label,Icon,count]) => (
                                        <button
                                            key={key}
                                            type="button"
                                            onClick={() => setTab(key)}
                                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${tab === key
                                                ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"
                                                : "text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
                                                }`}
                                        >
                                            <Icon className="w-3.5 h-3.5" />
                                            {label}
                                            <span className="opacity-60">{count}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="p-5">
                                {/* Activity log */}
                                {tab === "activity" && (
                                    <>
                                        <div className="mb-4 flex flex-wrap gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => setActivityType("")}
                                                className={`px-2.5 py-1 rounded-full text-xs border ${!activityType ? "border-stone-900 bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900" : "border-stone-200 text-stone-500 dark:text-stone-400 dark:border-stone-700"}`}
                                            >
                                                All {customer.activity.length}
                                            </button>
                                            {Object.entries(ACTIVITY_TYPES)
                                                .filter(([type]) => activityCounts[type])
                                                .map(([type,{ label }]) => (
                                                    <button
                                                        key={type}
                                                        type="button"
                                                        onClick={() => setActivityType(type)}
                                                        className={`px-2.5 py-1 rounded-full text-xs border ${activityType === type ? "border-stone-900 bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900" : "border-stone-200 text-stone-500 dark:text-stone-400 dark:border-stone-700"}`}
                                                    >
                                                        {label} {activityCounts[type]}
                                                    </button>
                                                ))}
                                        </div>
                                        {activity.length === 0 ? (
                                            <Empty>No activity recorded.</Empty>
                                        ) : (
                                            <ol className="relative border-l border-stone-200 dark:border-stone-800 ml-3 space-y-5">
                                                {activity.map((entry,index) => {
                                                    const meta = ACTIVITY_TYPES[entry.type] ?? ACTIVITY_TYPES.ACCOUNT;
                                                    const Icon = meta.icon;
                                                    return (
                                                        <li key={`${entry.type}-${entry.at}-${index}`} className="ml-6">
                                                            <span className={`absolute -left-3 flex items-center justify-center w-6 h-6 rounded-full ring-4 ring-white dark:ring-stone-950 ${meta.color}`}>
                                                                <Icon className="w-3 h-3 text-white" />
                                                            </span>
                                                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                                                                {entry.orderId && canOrders ? (
                                                                    <button type="button" onClick={() => setOrderId(entry.orderId)} className="text-left text-sm font-medium text-stone-900 dark:text-stone-100 hover:text-gold-700 hover:underline">
                                                                        {entry.title}
                                                                    </button>
                                                                ) : (
                                                                    <span className="text-sm font-medium text-stone-900 dark:text-stone-100">{entry.title}</span>
                                                                )}
                                                                <time className="text-xs text-stone-500 dark:text-stone-400">{formatDateTime(entry.at)}</time>
                                                            </div>
                                                            {entry.detail && <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">{entry.detail}</p>}
                                                        </li>
                                                    );
                                                })}
                                            </ol>
                                        )}
                                    </>
                                )}

                                {/* Orders */}
                                {tab === "orders" && (
                                    customer.orders.length === 0 ? (
                                        <Empty>This customer hasn't placed an order yet.</Empty>
                                    ) : (
                                        <>
                                            <div className="mb-3 flex flex-wrap gap-1.5">
                                                {Object.entries(customer.stats.statusCounts).map(([status,count]) => (
                                                    <span key={status} className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-300">
                                                        <StatusBadge status={status} /> {count}
                                                    </span>
                                                ))}
                                            </div>
                                            <div className="overflow-x-auto rounded-xl border border-stone-100 dark:border-stone-800">
                                                <table className="w-full text-xs text-left whitespace-nowrap text-stone-700 dark:text-stone-200">
                                                    <thead className="bg-stone-50 dark:bg-stone-900 text-xs font-semibold text-stone-500 dark:text-stone-400">
                                                        <tr>
                                                            <th className="px-3 py-2">Order</th>
                                                            <th className="px-3 py-2">Date</th>
                                                            <th className="px-3 py-2">Items</th>
                                                            <th className="px-3 py-2">Status</th>
                                                            <th className="px-3 py-2">Payment</th>
                                                            <th className="px-3 py-2 text-right">Total</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                                                        {customer.orders.map((order) => (
                                                            <tr key={order.id} onClick={canOrders ? () => setOrderId(order.id) : undefined} className={canOrders ? "cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-900" : ""} title={canOrders ? "Open order" : undefined}>
                                                                <td className="px-3 py-2 font-semibold text-gold-700">{order.orderNumber ?? `#${order.id}`}</td>
                                                                <td className="px-3 py-2 text-stone-500 dark:text-stone-400">{formatDateTime(order.createdAt)}</td>
                                                                <td className="px-3 py-2">{order.itemCount}</td>
                                                                <td className="px-3 py-2"><StatusBadge status={order.status} /></td>
                                                                <td className="px-3 py-2">
                                                                    {order.payment ? (
                                                                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${getPaymentStatusClasses(order.payment.paymentStatus)}`}>
                                                                            {order.payment.paymentMethod} • {order.payment.paymentStatus === "SUCCESS" ? "Received" : formatStatus(order.payment.paymentStatus)}
                                                                        </span>
                                                                    ) : "-"}
                                                                </td>
                                                                <td className="px-3 py-2 text-right font-mono font-bold">{formatMoney(order.grandTotal)}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </>
                                    )
                                )}

                                {/* Addresses */}
                                {tab === "addresses" && (
                                    customer.addresses.length === 0 ? (
                                        <Empty>No saved addresses.</Empty>
                                    ) : (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {customer.addresses.map((address) => (
                                                <div key={address.id} className="p-4 rounded-xl border border-stone-100 dark:border-stone-800 text-sm leading-6">
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-xs font-semibold text-stone-500 dark:text-stone-400 capitalize">{address.label || address.type}</span>
                                                        {address.isDefault && <span className="px-2 py-0.5 rounded-full bg-gold-100 text-gold-700 text-xs font-semibold">Default</span>}
                                                    </div>
                                                    <div className="mt-1 font-medium text-stone-900 dark:text-stone-100 capitalize">{[address.firstName,address.lastName].filter(Boolean).join(" ")}</div>
                                                    <div className="text-stone-600 dark:text-stone-300">
                                                        {address.address1}
                                                        {address.address2 && <>, {address.address2}</>}
                                                        <br />
                                                        {[address.city,address.state,address.postalCode].filter(Boolean).join(", ")}
                                                        <br />
                                                        {address.country}
                                                    </div>
                                                    <div className="text-xs text-stone-500 dark:text-stone-400">{address.mobile}</div>
                                                </div>
                                            ))}
                                        </div>
                                    )
                                )}

                                {/* Cart & wishlist */}
                                {tab === "cart" && (
                                    <div className="space-y-6">
                                        <section>
                                            <h3 className="mb-2 text-xs font-semibold text-stone-500 dark:text-stone-400 flex items-center gap-2">
                                                <ShoppingCart className="w-3.5 h-3.5" /> Cart
                                                {customer.cart.couponCode && <span className="normal-case tracking-normal font-semibold text-emerald-600">coupon {customer.cart.couponCode}</span>}
                                            </h3>
                                            {customer.cart.items.length === 0 ? (
                                                <Empty>The cart is empty.</Empty>
                                            ) : (
                                                <div className="space-y-2">
                                                    {customer.cart.items.map((item) => (
                                                        <ProductLine
                                                            key={item.id}
                                                            variant={item.variant}
                                                            right={
                                                                <>
                                                                    <div className="font-semibold">× {item.qty}</div>
                                                                    <div className="text-stone-500 dark:text-stone-400">{formatMoney((item.variant?.discountedPrice ?? item.variant?.price ?? 0) * item.qty)}</div>
                                                                </>
                                                            }
                                                        />
                                                    ))}
                                                </div>
                                            )}
                                        </section>
                                        <section>
                                            <h3 className="mb-2 text-xs font-semibold text-stone-500 dark:text-stone-400 flex items-center gap-2">
                                                <Heart className="w-3.5 h-3.5" /> Wishlist
                                            </h3>
                                            {customer.wishlist.length === 0 ? (
                                                <Empty>The wishlist is empty.</Empty>
                                            ) : (
                                                <div className="space-y-2">
                                                    {customer.wishlist.map((item) => (
                                                        <ProductLine
                                                            key={item.id}
                                                            variant={item.variant}
                                                            right={
                                                                <>
                                                                    <div className="font-semibold">{formatMoney(item.variant?.discountedPrice ?? item.variant?.price)}</div>
                                                                    <div className="text-stone-500 dark:text-stone-400">added {formatDate(item.addedAt)}</div>
                                                                </>
                                                            }
                                                        />
                                                    ))}
                                                </div>
                                            )}
                                        </section>
                                    </div>
                                )}

                                {/* Coupons */}
                                {tab === "coupons" && (
                                    <div className="space-y-6">
                                        <section>
                                            <h3 className="mb-2 text-xs font-semibold text-stone-500 dark:text-stone-400">Used</h3>
                                            {customer.coupons.used.length === 0 ? (
                                                <Empty>No coupons used.</Empty>
                                            ) : (
                                                <ul className="divide-y divide-stone-100 dark:divide-stone-800 rounded-xl border border-stone-100 dark:border-stone-800">
                                                    {customer.coupons.used.map((usage) => (
                                                        <li key={usage.id} className="px-4 py-2.5 flex items-center justify-between text-sm">
                                                            <span><span className="font-mono font-semibold">{usage.code}</span> <span className="text-stone-500 dark:text-stone-400 text-xs">{usage.name}</span></span>
                                                            <span className="text-xs text-stone-500 dark:text-stone-400">{usage.orderNumber} • {formatDate(usage.usedAt)}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </section>
                                        <section>
                                            <h3 className="mb-2 text-xs font-semibold text-stone-500 dark:text-stone-400">Assigned to this customer</h3>
                                            {customer.coupons.assigned.length === 0 ? (
                                                <Empty>No coupons assigned.</Empty>
                                            ) : (
                                                <div className="flex flex-wrap gap-2">
                                                    {customer.coupons.assigned.map((assignment) => (
                                                        <span key={assignment.id} className="px-3 py-1.5 rounded-lg border border-dashed border-emerald-300 text-emerald-700 text-xs font-mono font-semibold" title={assignment.name}>
                                                            {assignment.code}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </section>
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </aside>
            </div>

            {confirmBlock && customer && (
                <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4" onClick={() => !saving && setConfirmBlock(false)}>
                    <div className="w-full max-w-md rounded-2xl bg-white dark:bg-stone-900 p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
                        <h3 className="font-serif text-lg font-bold text-stone-900 dark:text-white">
                            {customer.isEnabled ? `Block ${customer.name}?` : `Unblock ${customer.name}?`}
                        </h3>
                        <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
                            {customer.isEnabled
                                ? "They'll be signed out straight away and won't be able to sign in or place orders. Their orders and history are kept, and you can unblock them at any time."
                                : "They'll be able to sign in and place orders again."}
                        </p>
                        <div className="mt-5 flex justify-end gap-2">
                            <button type="button" disabled={saving} onClick={() => setConfirmBlock(false)} className="px-4 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-sm">
                                Keep as is
                            </button>
                            <button
                                type="button"
                                disabled={saving}
                                onClick={toggleBlocked}
                                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-white disabled:opacity-60 ${customer.isEnabled ? "bg-red-600 hover:bg-red-700" : "bg-emerald-600 hover:bg-emerald-700"}`}
                            >
                                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                                {customer.isEnabled ? "Block account" : "Unblock account"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {orderId && (
                <div className="relative z-[55]">
                    <Update
                        orderId={orderId}
                        fetchOrder={getAdminOrder}
                        updateOrder={updateAdminOrder}
                        getProductByName={getProductByName}
                        onSaved={() => {
                            load();
                            onChanged?.();
                        }}
                        onClose={() => setOrderId(null)}
                    />
                </div>
            )}
        </>
    );
};

export default CustomerDetail;
