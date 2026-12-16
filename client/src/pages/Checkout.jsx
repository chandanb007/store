import React,{ useCallback,useEffect,useMemo,useRef,useState } from "react";
import { photo } from "../utils/photo.js";
import { Link,useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  MapPin,
  Plus,
  Pencil,
  Trash2,
  Star,
  Banknote,
  CreditCard,
  ShieldCheck,
  Truck,
  AlertTriangle,
  Loader2,
  Check,
  Package,
  Tag,
  LogIn,
  RefreshCw,
  X,
} from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";
import * as checkoutService from "../services/public/checkoutService.js";
import * as addressService from "../services/public/addressService.js";
import { AddressForm,MAX_ADDRESSES,addressToForm } from "../components/AddressForm.jsx";

const rupees = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;

/* ------------------------------------------------------------- Small parts */

const Step = ({ number,title,done,children,aside }) => (
  <section className="bg-white dark:bg-stone-900/70 border border-stone-200 dark:border-stone-800 rounded-2xl p-5 sm:p-6">
    <div className="flex items-center justify-between gap-3 mb-4">
      <h2 className="flex items-center gap-3 font-serif text-lg font-bold text-stone-900 dark:text-stone-100">
        <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${done ? "bg-emerald-600 text-white" : "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"}`}>
          {done ? <Check className="w-4 h-4" /> : number}
        </span>
        {title}
      </h2>
      {aside}
    </div>
    {children}
  </section>
);

/* -------------------------------------------------------------------- Page */

export const Checkout = () => {
  const {
    currentUser,
    gustCart,
    addNotification,
    placeOrder,
    removeCoupon,
    getUserCart,
    getUserAddresses,
  } = useApp();
  const navigate = useNavigate();

  const [data,setData] = useState(null); // cart summary from the server
  const [loading,setLoading] = useState(true);
  const [loadError,setLoadError] = useState("");
  const [addresses,setAddresses] = useState([]);
  const [selectedId,setSelectedId] = useState(null);
  const [formMode,setFormMode] = useState(null); // null | "new" | address id being edited
  const [savingAddress,setSavingAddress] = useState(false);
  const [paymentMethod,setPaymentMethod] = useState("COD");
  const [placing,setPlacing] = useState(false);
  const [orderError,setOrderError] = useState("");
  const placingRef = useRef(false);

  const loadSummary = useCallback(async () => {
    const response = await checkoutService.getCheckoutSummary();
    setData(response.data.data);
    return response.data.data;
  },[]);

  const loadAddresses = useCallback(async (preferId) => {
    const response = await addressService.getUserAddresses();
    const list = response.data.data ?? [];
    setAddresses(list);
    setSelectedId((current) => {
      const keep = [preferId,current].find((id) => id && list.some((a) => a.id === id));
      return keep ?? list.find((a) => a.isDefault)?.id ?? list[0]?.id ?? null;
    });
    if (!list.length) setFormMode("new");
    return list;
  },[]);

  useEffect(() => {
    if (!currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    Promise.all([loadSummary(),loadAddresses()])
      .catch((error) => setLoadError(error.response?.data?.message || "We couldn't load your cart. Check your connection and try again."))
      .finally(() => setLoading(false));
  },[currentUser?.id]);

  /* ----------------------------------------------------------- Addresses */

  const saveAddress = async (form) => {
    setSavingAddress(true);
    try {
      const response = formMode === "new"
        ? await addressService.addAddress(form)
        : await addressService.updateAddress(formMode,form);
      const saved = response.data.data;
      await loadAddresses(saved.id);
      setSelectedId(saved.id);
      setFormMode(null);
      getUserAddresses?.();
      addNotification("success",formMode === "new" ? "Address saved." : "Address updated.");
    } catch (error) {
      addNotification("error",error.response?.data?.message || "We couldn't save the address.");
    } finally {
      setSavingAddress(false);
    }
  };

  const removeAddress = async (address) => {
    if (!window.confirm(`Delete the address for ${address.firstName} in ${address.city}?`)) return;
    try {
      await addressService.deleteAddress(address.id);
      await loadAddresses();
      getUserAddresses?.();
      addNotification("info","Address deleted.");
    } catch (error) {
      addNotification("error",error.response?.data?.message || "We couldn't delete the address.");
    }
  };

  const makeDefault = async (address) => {
    try {
      await addressService.updateAddress(address.id,{ isDefault: true });
      await loadAddresses(address.id);
      getUserAddresses?.();
    } catch (error) {
      addNotification("error",error.response?.data?.message || "We couldn't change the default address.");
    }
  };

  /* -------------------------------------------------------------- Coupon */

  const dropCoupon = async () => {
    await removeCoupon();
    await loadSummary();
    getUserCart?.();
  };

  /* --------------------------------------------------------------- Order */

  const summary = data?.summary;
  const items = data?.items ?? [];
  const selectedAddress = addresses.find((a) => a.id === selectedId);
  const itemIssues = items.filter((item) => item.issue);
  const couponIssue = summary?.coupon?.issue;

  // Why the button is off, shown under it.
  const blocker = !items.length
    ? "Your cart is empty."
    : itemIssues.length
      ? "Some items can't be ordered as they are. Update your cart."
      : couponIssue
        ? "Remove the coupon that no longer applies, or update your cart."
        : !selectedAddress
          ? "Add or choose a delivery address."
          : formMode !== null
            ? "Save or cancel the address you're editing."
            : null;

  const submitOrder = async () => {
    if (placingRef.current || blocker) return;
    placingRef.current = true; // blocks a second click before the re-render
    setPlacing(true);
    setOrderError("");
    const result = await placeOrder({
      addressId: selectedId,
      paymentMethod,
      expectedTotal: summary.grandTotal,
    });
    if (result?.orderNumber) {
      navigate(`/success/${result.orderNumber}`,{ replace: true });
      return;
    }
    setOrderError(result?.error ?? "We couldn't place your order.");
    // Prices, stock or the coupon may have changed: show the current state.
    try {
      await loadSummary();
      await loadAddresses();
    } catch {
      /* keep what is on screen */
    }
    placingRef.current = false;
    setPlacing(false);
  };

  const guestCount = useMemo(
    () => (gustCart ?? []).reduce((count,item) => count + (Number(item.quantity) || 0),0),
    [gustCart],
  );

  /* ----------------------------------------------------------- Rendering */

  if (!currentUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5">
        <LogIn className="w-10 h-10 mx-auto text-gold-600" />
        <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100">Sign in to check out</h1>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          {guestCount
            ? `Your ${guestCount} item${guestCount === 1 ? " stays" : "s stay"} in your cart: they'll be added to your account when you sign in.`
            : "Sign in to see your cart and place an order."}
        </p>
        <div className="flex justify-center gap-3">
          <Link to="/account?next=/checkout" className="px-5 py-2.5 rounded-xl bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 text-sm font-bold">
            Sign in or create an account
          </Link>
          <Link to="/cart" className="px-5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-sm font-semibold text-stone-700 dark:text-stone-200">
            Back to cart
          </Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-24 flex items-center justify-center gap-3 text-stone-500" aria-busy="true">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading checkout…
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <AlertTriangle className="w-10 h-10 mx-auto text-amber-500" />
        <p className="text-sm text-stone-600 dark:text-stone-300">{loadError}</p>
        <button type="button" onClick={() => window.location.reload()} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-stone-300 text-sm font-semibold">
          <RefreshCw className="w-4 h-4" /> Try again
        </button>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <Package className="w-10 h-10 mx-auto text-stone-300" />
        <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100">Your cart is empty</h1>
        <p className="text-sm text-stone-500">Add something you love, then come back to check out.</p>
        <Link to="/shop" className="inline-block px-5 py-2.5 rounded-xl bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 text-sm font-bold">
          Continue shopping
        </Link>
      </div>
    );
  }

  const canAddAddress = addresses.length < MAX_ADDRESSES;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 text-stone-800 dark:text-stone-100">
      <div className="flex items-center justify-between mb-6">
        <Link to="/cart" className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-stone-500 hover:text-stone-900 dark:hover:text-stone-200">
          <ArrowLeft className="w-4 h-4" /> Back to cart
        </Link>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="w-4 h-4" /> Secure checkout
        </span>
      </div>
      <h1 className="font-serif text-3xl font-bold text-stone-900 dark:text-white mb-6">Checkout</h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Address */}
          <Step
            number={1}
            title="Delivery address"
            done={Boolean(selectedAddress) && formMode === null}
            aside={canAddAddress && formMode === null && addresses.length > 0 && (
              <button type="button" onClick={() => setFormMode("new")} className="inline-flex items-center gap-1 text-xs font-semibold text-gold-700 dark:text-gold-400 hover:underline">
                <Plus className="w-3.5 h-3.5" /> New address
              </button>
            )}
          >
            <div className="space-y-3" role="radiogroup" aria-label="Delivery address">
              {addresses.map((address) =>
                formMode === address.id ? (
                  <AddressForm
                    key={address.id}
                    initial={addressToForm(address)}
                    onSave={saveAddress}
                    onCancel={() => setFormMode(null)}
                    saving={savingAddress}
                    submitLabel="Save and deliver here"
                    canBeDefault={!address.isDefault}
                  />
                ) : (
                  <div
                    key={address.id}
                    role="radio"
                    aria-checked={selectedId === address.id}
                    tabIndex={0}
                    onClick={() => setSelectedId(address.id)}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(),setSelectedId(address.id))}
                    className={`relative p-4 rounded-xl border cursor-pointer transition ${selectedId === address.id ? "border-gold-500 ring-2 ring-gold-500/25 bg-gold-50 dark:bg-stone-950/40" : "border-stone-200 dark:border-stone-700 hover:border-stone-400"}`}
                  >
                    <div className="flex items-start gap-3">
                      <span className={`mt-0.5 w-4 h-4 rounded-full border-2 shrink-0 ${selectedId === address.id ? "border-gold-600 bg-gold-600 shadow-[inset_0_0_0_2px_white] dark:shadow-[inset_0_0_0_2px_#1c1917]" : "border-stone-400"}`} />
                      <div className="min-w-0 flex-1 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-stone-900 dark:text-stone-100">{[address.firstName,address.lastName].filter(Boolean).join(" ")}</span>
                          <span className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-[10px] font-bold uppercase tracking-wider text-stone-500">
                            {address.label || { HOME: "Home",OFFICE: "Work",OTHER: "Other" }[address.type] || address.type}
                          </span>
                          {address.isDefault && <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Default</span>}
                        </div>
                        <p className="mt-1 text-stone-600 dark:text-stone-300">
                          {[address.address1,address.address2].filter(Boolean).join(", ")}, {address.city}, {address.state} {address.postalCode}
                        </p>
                        <p className="text-stone-500 text-xs mt-0.5">Phone {address.mobile}</p>
                        <div className="flex flex-wrap gap-3 mt-2 text-xs font-semibold" onClick={(e) => e.stopPropagation()}>
                          <button type="button" onClick={() => setFormMode(address.id)} className="inline-flex items-center gap-1 text-stone-600 dark:text-stone-300 hover:underline">
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                          {!address.isDefault && (
                            <button type="button" onClick={() => makeDefault(address)} className="inline-flex items-center gap-1 text-stone-600 dark:text-stone-300 hover:underline">
                              <Star className="w-3 h-3" /> Make default
                            </button>
                          )}
                          <button type="button" onClick={() => removeAddress(address)} className="inline-flex items-center gap-1 text-red-600 hover:underline">
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ),
              )}

              {formMode === "new" && (
                <AddressForm
                  initial={{ firstName: currentUser.firstName ?? "",lastName: currentUser.lastName ?? "",mobile: currentUser.mobile ?? "" }}
                  onSave={saveAddress}
                  onCancel={() => setFormMode(null)}
                  saving={savingAddress}
                  submitLabel="Save and deliver here"
                  canBeDefault={addresses.length > 0}
                />
              )}
              {!canAddAddress && formMode === null && (
                <p className="text-[11px] text-stone-400">You've saved {MAX_ADDRESSES} addresses, the most allowed. Delete one to add another.</p>
              )}
            </div>
          </Step>

          {/* 2. Payment */}
          <Step number={2} title="Payment" done>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Payment method">
              <button
                type="button"
                role="radio"
                aria-checked={paymentMethod === "COD"}
                onClick={() => setPaymentMethod("COD")}
                className={`p-4 rounded-xl border text-left ${paymentMethod === "COD" ? "border-gold-500 ring-2 ring-gold-500/25" : "border-stone-200 dark:border-stone-700"}`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                  <Banknote className="w-4 h-4 text-emerald-600" /> Cash on delivery
                </span>
                <span className="block mt-1 text-xs text-stone-500">Pay {rupees(summary.grandTotal)} by cash or UPI when your order arrives.</span>
              </button>
              <div className="p-4 rounded-xl border border-dashed border-stone-200 dark:border-stone-700 text-left opacity-60" aria-disabled="true">
                <span className="flex items-center gap-2 text-sm font-semibold text-stone-500">
                  <CreditCard className="w-4 h-4" /> Cards, UPI & net banking
                </span>
                <span className="block mt-1 text-xs text-stone-400">Online payment is coming soon.</span>
              </div>
            </div>
          </Step>

          {/* 3. Items */}
          <Step
            number={3}
            title={`Review items (${summary.itemCount})`}
            done={!itemIssues.length}
            aside={<Link to="/cart" className="text-xs font-semibold text-gold-700 dark:text-gold-400 hover:underline">Edit cart</Link>}
          >
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-3">
                  <div className="w-14 h-14 rounded-lg bg-stone-100 dark:bg-stone-800 overflow-hidden shrink-0">
                    {item.variant.image ? (
                      <img src={photo(item.variant.image, 240)} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <Package className="w-6 h-6 m-4 text-stone-300" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link to={`/product/${item.product.id}?option=${item.variant.id}`} className="block text-sm font-semibold text-stone-900 dark:text-stone-100 truncate hover:underline">
                      {item.product.title}
                    </Link>
                    <p className="text-[11px] text-stone-400 font-mono">{item.variant.sku}</p>
                    <p className="text-xs text-stone-500">
                      {item.qty} × {rupees(item.unitPrice)}
                      {item.variant.discountedPrice && item.variant.discountedPrice < item.variant.price && (
                        <span className="ml-1.5 line-through text-stone-400">{rupees(item.variant.price)}</span>
                      )}
                    </p>
                    {item.issue && (
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-red-600">
                        <AlertTriangle className="w-3 h-3" /> {item.issue}
                      </p>
                    )}
                  </div>
                  <span className="text-sm font-bold tabular-nums text-stone-900 dark:text-stone-100">{rupees(item.totalPrice)}</span>
                </li>
              ))}
            </ul>
          </Step>
        </div>

        {/* Summary */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24">
          <div className="bg-white dark:bg-stone-900/70 border border-stone-200 dark:border-stone-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-stone-100">Order summary</h2>

            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-stone-500">Items ({summary.itemCount})</dt>
                <dd className="tabular-nums">{rupees(summary.subTotal)}</dd>
              </div>

              {summary.coupon && (
                <div className={`rounded-lg p-2.5 -mx-1 ${couponIssue ? "bg-amber-50 dark:bg-amber-950/30" : "bg-emerald-50 dark:bg-emerald-950/30"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="flex items-center gap-1.5 text-stone-700 dark:text-stone-200">
                      <Tag className="w-3.5 h-3.5" /> Coupon <span className="font-mono font-semibold">{summary.coupon.code}</span>
                      <button type="button" onClick={dropCoupon} aria-label={`Remove coupon ${summary.coupon.code}`} className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </dt>
                    <dd className="tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {summary.discount ? `−${rupees(summary.discount)}` : summary.coupon.discountType === "FREE_SHIPPING" && !couponIssue ? "Free delivery" : "—"}
                    </dd>
                  </div>
                  {couponIssue && <p className="mt-1 text-[11px] text-amber-800 dark:text-amber-300">{couponIssue}</p>}
                </div>
              )}

              <div className="flex justify-between">
                <dt className="text-stone-500 flex items-center gap-1.5"><Truck className="w-3.5 h-3.5" /> Delivery</dt>
                <dd className="tabular-nums">{summary.shipping ? rupees(summary.shipping) : <span className="font-semibold text-emerald-700 dark:text-emerald-400">Free</span>}</dd>
              </div>

              <div className="flex justify-between items-baseline pt-3 border-t border-stone-200 dark:border-stone-800">
                <dt className="font-bold text-stone-900 dark:text-stone-100">Total</dt>
                <dd className="text-xl font-bold tabular-nums text-stone-900 dark:text-stone-100">{rupees(summary.grandTotal)}</dd>
              </div>
              {summary.totalSavings > 0 && (
                <p className="text-right text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">You save {rupees(summary.totalSavings)}</p>
              )}
            </dl>

            {selectedAddress && formMode === null && (
              <div className="flex gap-2 text-xs text-stone-500 dark:text-stone-400 border-t border-stone-100 dark:border-stone-800 pt-3">
                <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>
                  Delivering to <strong className="text-stone-700 dark:text-stone-200">{selectedAddress.firstName}</strong>, {selectedAddress.city} {selectedAddress.postalCode}
                </span>
              </div>
            )}

            {orderError && (
              <div role="alert" className="flex gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                <AlertTriangle className="w-4 h-4 shrink-0" /> <span>{orderError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={submitOrder}
              disabled={Boolean(blocker) || placing}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-gold-500 hover:bg-gold-600 text-stone-950 text-sm font-bold uppercase tracking-wider disabled:bg-stone-200 disabled:text-stone-500 dark:disabled:bg-stone-800 disabled:cursor-not-allowed"
            >
              {placing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              {placing ? "Placing your order…" : `Place order · ${rupees(summary.grandTotal)}`}
            </button>
            {blocker && <p className="text-center text-[11px] text-amber-700 dark:text-amber-400">{blocker}</p>}
            <p className="text-center text-[11px] text-stone-400">
              You'll pay {rupees(summary.grandTotal)} when the order is delivered.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};
