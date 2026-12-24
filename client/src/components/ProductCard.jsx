import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Heart, Package, ShoppingBag } from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";
import { photo } from "../utils/photo.js";
import { imagesOf } from "./Gallery.jsx";
import { Price } from "./Price.jsx";
import { QuickView } from "./QuickView.jsx";
import { Stars } from "./Stars.jsx";

const priceOf = (variant) => Number(variant.discountedPrice ?? variant.price ?? 0);

export const ProductCard = ({ product }) => {
  const { addToCart, toggleWishlist, wishlist, addNotification, currentUser } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const variants = (product.variants ?? []).filter((v) => v.isEnabled !== false);
  const cheapest = [...variants].sort((a, b) => priceOf(a) - priceOf(b))[0];
  const prices = new Set(variants.map(priceOf));
  const soldOut = !variants.some((v) => v.qty > 0);
  const saved = wishlist.some((item) => item.productId === product.id);
  const image = [product.image, ...imagesOf(product.productMedia), ...variants.flatMap((v) => imagesOf(v.productMedia))].find(Boolean);
  const badge = soldOut ? "Out of stock" : product.isBestSeller ? "Best seller" : product.isTrending ? "Trending" : null;

  const add = async (quantity, variant) => {
    const added = await addToCart(product, quantity, variant);
    // Guests are told by the cart itself.
    if (added && currentUser) addNotification("success", `${product.title} added to your cart.`);
    return added;
  };
  const buy = async () => {
    if (variants.length > 1) return setOpen(true);
    setBusy(true);
    await add(1, variants[0]);
    setBusy(false);
  };

  return (
    <article className="card group relative flex flex-col overflow-hidden transition-shadow duration-200 hover:shadow-lg">
      <div className="relative aspect-square overflow-hidden bg-stone-100 dark:bg-stone-800 flex items-center justify-center">
        {image
          ? <img src={photo(image, 800)} alt="" loading="lazy" className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${soldOut ? "opacity-60" : ""}`} />
          : <Package className="w-10 h-10 text-stone-400" />}
        {badge && <span className={`absolute top-3 left-3 px-2.5 py-1 rounded-full text-xs font-semibold text-white ${soldOut ? "bg-stone-700" : "bg-maroon-500"}`}>{badge}</span>}
      </div>

      <div className="flex flex-col flex-1 gap-1 p-3 sm:p-4">
        {product.category && <p className="text-xs text-stone-600 dark:text-stone-400 truncate capitalize">{product.category.name}</p>}
        <h3 className="text-sm sm:text-base font-semibold leading-snug text-stone-900 dark:text-stone-100 line-clamp-2 break-words">
          {/* The whole card opens the product; the buttons lie on top of that link. */}
          <Link to={`/product/${encodeURIComponent(product.slug)}`} className="after:absolute after:inset-0 capitalize">{product.title}</Link>
        </h3>
        {product.reviewCount > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-stone-600 dark:text-stone-300"><Stars rating={product.rating} size="w-3.5 h-3.5" /> {product.rating} ({product.reviewCount})</p>
        )}
        <div className="mt-auto pt-2 space-y-3">
          {cheapest && <Price price={priceOf(cheapest)} was={Number(cheapest.price)} from={prices.size > 1} />}
          {soldOut
            ? <span className="btn-outline relative w-full px-2 pointer-events-none">View product</span>
            : (
              <button type="button" onClick={buy} disabled={busy} aria-haspopup={variants.length > 1 ? "dialog" : undefined} aria-label={`${variants.length > 1 ? "Choose options for" : "Add to cart:"} ${product.title}`} className="btn-primary relative w-full px-2">
                {variants.length > 1 ? "Choose options" : <><ShoppingBag className="hidden sm:block w-4 h-4" /> Add to cart</>}
              </button>
            )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => toggleWishlist(product)}
        aria-label={`${saved ? "Remove from" : "Save to"} wishlist: ${product.title}`}
        aria-pressed={saved}
        className="btn-icon !absolute top-2 right-2 bg-white/90 dark:bg-stone-900/90 shadow-sm"
      >
        <Heart className={`w-5 h-5 ${saved ? "fill-rose-500 text-rose-500" : ""}`} />
      </button>

      {open && <QuickView product={product} variants={variants} onAdd={add} onClose={() => setOpen(false)} />}
    </article>
  );
};
