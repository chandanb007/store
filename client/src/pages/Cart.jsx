import React, { useMemo, useState } from "react";
import { photo } from "../utils/photo.js";
import { Link, useNavigate } from "react-router-dom";
import { optionLabel } from "../components/OptionPicker.jsx";
import { Price, rupees } from "../components/Price.jsx";
import { QuantityStepper } from "../components/QuantityStepper.jsx";
import { useApp } from "../contexts/AppContext.jsx";
import {
  Trash2,
  ArrowLeft,
  ShoppingBag,
} from "lucide-react";

export const Cart = () => {
  const {
    cart,
    gustCart,
    updateGustCartQty,
    updateUserCartQty,
    removeFromCart,
    addNotification,
    currentUser,
    removeFromUserCart,
    clearCart,
    applyCoupon,
    removeCoupon
  } = useApp();

  const navigate = useNavigate();

  const [couponCode, setCouponCode] = useState("");
  const [activeCoupon, setActiveCoupon] = useState("");

  /*
   * ----------------------------------------------------
   * Normalize cart items
   * ----------------------------------------------------
   *
   * Your logged-in and guest carts currently have
   * different structures.
   *
   * Logged-in:
   * item.product
   * item.variant
   * item.qty
   *
   * Guest:
   * item.product
   * item.selectedVariant
   * item.quantity
   *
   * Normalize them here so the JSX doesn't need to
   * repeatedly check currentUser.
   */

  const cartItems = useMemo(() => {
    if (currentUser) {
      return cart?.[0]?.items ?? [];
    }

    return gustCart ?? [];
  }, [currentUser, cart, gustCart]);

  const normalizedItems = useMemo(() => {
    return cartItems.map((item) => {
      const variant = currentUser
        ? item?.variant
        : item?.selectedVariant;

      const quantity = currentUser
        ? Number(item?.qty ?? 0)
        : Number(item?.quantity ?? 0);

      const product = item?.product ?? {};

      const regularPrice = Number(
        variant?.price ?? variant?.price ?? 0
      );

      const discountPrice = Number(
        variant?.discountedPrice ?? 0
      );

      const hasDiscount =
        discountPrice > 0 && discountPrice < regularPrice;

      const sellingPrice = hasDiscount
        ? discountPrice
        : regularPrice;

      const image = currentUser
        ? variant?.image ?? product?.image ?? ""
        : product?.image ?? "";

      return {
        ...item,
        product,
        variant,
        quantity,
        regularPrice,
        sellingPrice,
        hasDiscount,
        image,
      };
    });
  }, [cartItems, currentUser]);

  /*
   * ----------------------------------------------------
   * Subtotal
   * ----------------------------------------------------
   */

  const subtotal = useMemo(() => {
    // For logged-in users your API already provides summary.
    if (currentUser) {
      return Number(cart?.[0]?.summary?.subTotal ?? 0);
    }

    // Guest cart needs to calculate subtotal.
    return normalizedItems.reduce(
      (total, item) =>
        total + item.sellingPrice * item.quantity,
      0
    );
  }, [currentUser, cart, normalizedItems]);

  /*
   * ----------------------------------------------------
   * Shipping
   * ----------------------------------------------------
   */

  // Same rule as the server: a flat ₹100 delivery charge.
  const shippingCharge = currentUser ? cart[0]?.summary?.shipping : subtotal > 0 ? 100 : 0;

  /*
   * ----------------------------------------------------
   * Order total
   * ----------------------------------------------------
   */

  const orderTotal = Math.max(
    0,
    subtotal - (cart[0]?.summary?.discount > 0 ? cart[0].summary.discount : 0) + shippingCharge
  );

  /*
   * ----------------------------------------------------
   * Apply coupon
   * ----------------------------------------------------
   */

  const handleApplyCoupon = async (e) => {
    e.preventDefault();

    const code = couponCode.trim().toUpperCase();

    if (!code) {
      return;
    }
    
    const couponApplied = await applyCoupon(code); 
    if (couponApplied) {
      setActiveCoupon(couponApplied);
      
        addNotification(
        "success",
        `Coupon applied`
      );
    }
    setCouponCode("");
  };

  /*
   * ----------------------------------------------------
   * Handle cart quantity
   * ----------------------------------------------------
   */

  const handleQuantityChange = (item, newQuantity) => {
    if (newQuantity < 1) {
      return;
    }
    const productId = item.product?.id;
    const variant = item.variant;
    if (currentUser) {
      updateUserCartQty(item.id,newQuantity);
    } else {
      updateGustCartQty(
        productId,
        newQuantity,
        variant || ""
      );
    }
  };

  /*
   * ----------------------------------------------------
   * Remove cart item
   * ----------------------------------------------------
   */

  const handleRemoveItem = (item) => {
    const productId = item.product?.id;
    const variant = item.variant;
    if (currentUser) {
      removeFromUserCart(item.id); 
    } else {
      removeFromCart(
      productId,
      variant || ""
    );  
    }
    
  };
  const handleClearCart = () => {
    clearCart();
  }

  /*
   * ----------------------------------------------------
   * Checkout
   * ----------------------------------------------------
   */

  const handleCheckoutRedirect = () => {
    if (activeCoupon) {
      navigate(
        `/checkout?coupon=${encodeURIComponent(activeCoupon)}`
      );
      return;
    }

    navigate("/checkout");
  };
  const handleCouponRemove = async () => {
    const response = await removeCoupon();
    if (response) {
       setActiveCoupon();
      setCouponCode("");
        addNotification(
        "success",
        `Coupon removed`
      );
    }
  }

  /*
   * ----------------------------------------------------
   * Empty cart
   * ----------------------------------------------------
   */

  if (normalizedItems.length === 0) {
    return (
      <div className="page py-20 text-center space-y-4">
        <ShoppingBag className="w-12 h-12 mx-auto text-stone-400" />
        <h1 className="page-title">Your cart is empty</h1>
        <p className="text-sm text-stone-600 dark:text-stone-400">Products you add will show up here.</p>
        <Link to="/shop" className="btn-primary capitalize">Browse products</Link>
      </div>
    );
  }

  const summary = cart[0]?.summary;
  const discount = summary?.discount ?? 0;

  return (
    <div className="page py-8 space-y-6">
      <h1 className="page-title">Your cart</h1>

      <div className="grid lg:grid-cols-[1fr_22rem] gap-6 items-start">
        <div className="space-y-3 min-w-0">
          <ul className="card divide-y divide-stone-200 dark:divide-stone-800">
            {normalizedItems.map((item) => {
              const { product, variant, quantity, sellingPrice, regularPrice, image } = item;
              const href = `/product/${product?.id}${variant?.id ? `?option=${variant.id}` : ""}`;
              return (
                <li key={`${product?.id}-${variant?.id ?? "default"}`} className="flex gap-4 p-4 sm:p-5">
                  <Link to={href} tabIndex={-1} aria-hidden="true" className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-xl overflow-hidden bg-stone-100 dark:bg-stone-800 flex items-center justify-center">
                    {image
                      ? <img src={photo(image, 240)} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      : <ShoppingBag className="w-6 h-6 text-stone-400" />}
                  </Link>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <Link to={href} className="font-semibold text-sm sm:text-base text-stone-900 dark:text-stone-100 hover:underline line-clamp-2 break-words capitalize">{product?.title}</Link>
                        {variant && <p className="text-sm text-stone-600 dark:text-stone-400 break-words">{optionLabel(variant)}</p>}
                      </div>
                      <p className="shrink-0 font-bold tabular-nums text-stone-900 dark:text-stone-100">{rupees(sellingPrice * quantity)}</p>
                    </div>
                    <Price price={sellingPrice} was={regularPrice} className="text-sm" />
                    <div className="flex items-center justify-between gap-3">
                      <QuantityStepper quantity={quantity} onChange={(next) => handleQuantityChange(item, next)} label={`quantity of ${product?.title}`} />
                      <button type="button" onClick={() => handleRemoveItem(item)} aria-label={`Remove ${product?.title}`} className="inline-flex items-center gap-1.5 min-h-10 px-2 text-sm font-medium text-stone-600 dark:text-stone-300 hover:text-red-600 dark:hover:text-red-400">
                        <Trash2 className="w-4 h-4" /> Remove
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between gap-4">
            <Link to="/shop" className="text-link inline-flex items-center gap-1.5 text-sm py-2.5 capitalize"><ArrowLeft className="w-4 h-4" /> Continue shopping</Link>
            <button type="button" onClick={handleClearCart} className="text-sm font-medium py-2.5 text-stone-600 dark:text-stone-300 hover:underline underline-offset-4">Empty cart</button>
          </div>
        </div>

        <aside aria-label="Order summary" className="card p-5 sm:p-6 space-y-5 lg:sticky lg:top-24">
          <h2 className="font-semibold text-stone-900 dark:text-stone-100">Order summary</h2>

          <form onSubmit={handleApplyCoupon} className="space-y-1.5">
            <label htmlFor="coupon" className="text-sm font-medium text-stone-700 dark:text-stone-200 capitalize">Coupon code</label>
            <div className="flex gap-2">
              <input
                id="coupon"
                type="text"
                autoComplete="off"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                className="w-full min-w-0 px-3 text-sm uppercase rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100"
              />
              <button type="submit" className="btn-outline px-4">Apply</button>
            </div>
          </form>

          {/* A coupon that stopped qualifying (e.g. items removed below its minimum) */}
          {summary?.coupon?.issue && (
            <div className="flex items-start justify-between gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-800 dark:text-amber-300">
              <span>Coupon {summary.coupon.code}: {summary.coupon.issue}</span>
              <button type="button" onClick={handleCouponRemove} className="font-semibold underline shrink-0">Remove</button>
            </div>
          )}

          <dl className="space-y-3 text-sm tabular-nums text-stone-600 dark:text-stone-300">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{rupees(subtotal)}</dd></div>
            {discount > 0 && (
              <div className="flex justify-between gap-3 font-medium text-emerald-700 dark:text-emerald-400">
                <dt>Coupon {summary.coupon?.code} <button type="button" onClick={handleCouponRemove} aria-label="Remove coupon" className="ml-1 underline font-normal">Remove</button></dt>
                <dd>−{rupees(discount)}</dd>
              </div>
            )}
            <div className="flex justify-between"><dt>Delivery</dt><dd>{shippingCharge === 0 ? "Free" : rupees(shippingCharge)}</dd></div>
            <div className="flex justify-between items-baseline pt-4 border-t border-stone-200 dark:border-stone-800 text-stone-900 dark:text-white font-bold">
              <dt>Total</dt><dd className="text-xl">{rupees(orderTotal)}</dd>
            </div>
          </dl>

          <button type="button" onClick={handleCheckoutRedirect} className="btn-primary w-full">Check out</button>
        </aside>
      </div>
    </div>
  );
};
