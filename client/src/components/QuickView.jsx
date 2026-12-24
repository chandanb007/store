import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Heart, ShoppingBag, X } from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";
import { Gallery, imagesOf } from "./Gallery.jsx";
import { OptionPicker } from "./OptionPicker.jsx";
import { Price } from "./Price.jsx";
import { QuantityStepper } from "./QuantityStepper.jsx";
import { Stars } from "./Stars.jsx";

// Choose an option and add it to the cart without leaving the list.
export const QuickView = ({ product, variants, onAdd, onClose }) => {
  const { toggleWishlist, wishlist } = useApp();
  const [variant, setVariant] = useState(variants.find((v) => v.qty > 0) ?? variants[0]);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const box = useRef(null);

  // The page behind stays still, and focus goes back to the button that opened this.
  useEffect(() => {
    const opener = document.activeElement;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    box.current.focus();
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, []);

  const onKeyDown = (e) => {
    if (e.key === "Escape") onClose();
    if (e.key !== "Tab") return;
    const items = [...box.current.querySelectorAll("a[href], button:not(:disabled)")];
    const edge = e.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement !== edge && !(e.shiftKey && document.activeElement === box.current)) return;
    e.preventDefault();
    (e.shiftKey ? items.at(-1) : items[0]).focus();
  };

  const images = [...new Set([...imagesOf(variant.productMedia), ...imagesOf(product.productMedia), product.image].filter(Boolean))];
  const saved = wishlist.some((item) => item.variantId === variant.id);
  const stock = variant.qty;

  const add = async () => {
    setBusy(true);
    const added = await onAdd(quantity, variant);
    if (added) onClose();
    else setBusy(false);
  };

  // Outside the page's own boxes, but still inside the store's theme.
  return createPortal(
    <div className="store-theme !bg-stone-950/60 fixed inset-0 z-40 overflow-y-auto overscroll-contain font-sans" onKeyDown={onKeyDown}>
      <div className="min-h-full flex items-end sm:items-center justify-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div
          ref={box}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="card relative w-full max-w-4xl rounded-b-none sm:rounded-b-2xl p-5 sm:p-8 grid md:grid-cols-2 gap-6 md:gap-8 shadow-2xl !outline-none"
        >
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon !absolute top-3 right-3 z-10 bg-white dark:bg-stone-900">
            <X className="w-5 h-5" />
          </button>
          <Gallery key={variant.id} images={images} title={product.title} />
          <div className="space-y-5 min-w-0">
            <div className="space-y-2 md:pr-10">
              <h2 id={titleId} className="section-title break-words capitalize">{product.title}</h2>
              {product.reviewCount > 0 && (
                <p className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300"><Stars rating={product.rating} /> {product.rating} ({product.reviewCount})</p>
              )}
              <Price price={variant.discountedPrice ?? variant.price} was={variant.price} className="text-2xl" />
              <p role="status" className={`text-sm font-semibold ${stock <= 0 ? "text-red-600 dark:text-red-400" : stock <= 5 ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                {stock <= 0 ? "Out of stock" : stock <= 5 ? `Only ${stock} left` : "In stock"}
              </p>
            </div>
            <OptionPicker variants={variants} variant={variant} onChoose={(next) => { setVariant(next); setQuantity(1); }} />
            {stock > 0 && (
              <div className="flex items-center gap-3 text-sm text-stone-600 dark:text-stone-300">
                Quantity <QuantityStepper quantity={quantity} max={Math.min(stock, 99)} onChange={setQuantity} />
              </div>
            )}
            <div className="flex gap-3">
              <button type="button" onClick={add} disabled={busy || stock <= 0} className="btn-primary flex-1">
                <ShoppingBag className="w-4 h-4" /> {stock > 0 ? "Add to cart" : "Out of stock"}
              </button>
              <button type="button" onClick={() => toggleWishlist(product, variant)} aria-pressed={saved} aria-label={saved ? "Remove from wishlist" : "Save to wishlist"} className="btn-outline px-3.5">
                <Heart className={`w-5 h-5 ${saved ? "fill-rose-500 text-rose-500" : ""}`} />
              </button>
            </div>
            <Link to={`/product/${encodeURIComponent(product.slug)}?option=${variant.id}`} className="text-link inline-block text-sm py-1">See full details</Link>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
