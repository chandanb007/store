import React, { useCallback, useEffect, useState } from "react";
import { photo } from "../utils/photo.js";
import { Link } from "react-router-dom";
import { Heart, Loader2, Package, ShoppingBag, Trash2 } from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";

const rupees = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;

const stockText = (item) => {
  if (!item.available) return ["No longer available", "text-stone-500 dark:text-stone-400"];
  if (item.qty <= 0) return ["Out of stock", "text-red-600 dark:text-red-400"];
  if (item.qty <= 5) return [`Only ${item.qty} left`, "text-amber-700 dark:text-amber-400"];
  return ["In stock", "text-emerald-700 dark:text-emerald-400"];
};

const WishlistItem = ({ item, onMove, onRemove, busy }) => {
  const [stock, tone] = stockText(item);
  const link = `/product/${item.productId}?option=${item.variantId}`;
  const onSale = item.discountedPrice > 0 && item.discountedPrice < item.price;
  return (
    <li className="flex flex-col border border-stone-200 dark:border-stone-700 rounded-xl overflow-hidden">
      <div className="relative aspect-[4/3] bg-stone-100 dark:bg-stone-800 flex items-center justify-center">
        {item.image ? (
          <img src={photo(item.image, 240)} alt="" loading="lazy" className={`w-full h-full object-cover ${item.available && item.qty > 0 ? "" : "opacity-50"}`} />
        ) : (
          <Package className="w-8 h-8 text-stone-400" />
        )}
        <button
          type="button"
          onClick={() => onRemove(item)}
          disabled={busy}
          aria-label={`Remove ${item.title} from wishlist`}
          title="Remove"
          className="absolute top-2 right-2 p-2 rounded-full bg-white/90 dark:bg-stone-900/90 text-stone-600 dark:text-stone-300 hover:text-red-600 shadow cursor-pointer disabled:opacity-60"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 flex flex-col gap-1 p-4">
        {item.available ? (
          <Link to={link} className="text-sm font-semibold text-stone-900 dark:text-stone-100 hover:underline">{item.title}</Link>
        ) : (
          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">{item.title}</p>
        )}
        {item.options && <p className="text-xs text-stone-500 dark:text-stone-400">{item.options}</p>}
        {item.price != null && (
          <p className="text-sm font-bold text-stone-900 dark:text-white tabular-nums">
            {rupees(onSale ? item.discountedPrice : item.price)}
            {onSale && <s className="ml-2 text-xs font-normal text-stone-500 dark:text-stone-400">{rupees(item.price)}</s>}
          </p>
        )}
        <p className={`text-xs font-semibold ${tone}`}>{stock}</p>
        {item.available && item.qty > 0 && (
          <button
            type="button"
            onClick={() => onMove(item)}
            disabled={busy}
            className="mt-auto inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-bold cursor-pointer disabled:opacity-60 disabled:cursor-wait"
          >
            <ShoppingBag className="w-3.5 h-3.5" /> Move to cart
          </button>
        )}
      </div>
    </li>
  );
};

export const Wishlist = () => {
  const { wishlist, loadWishlist, removeFromWishlist, moveToCart, currentUser } = useApp();
  const [status, setStatus] = useState("loading");
  const [busyId, setBusyId] = useState(null);

  // Always reload on opening, so prices and stock are current.
  const load = useCallback(async () => {
    setStatus("loading");
    try {
      await loadWishlist();
      setStatus("ready");
    } catch {
      setStatus("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const run = (action) => async (item) => {
    setBusyId(item.variantId);
    await action(item);
    setBusyId(null);
  };

  const items = wishlist.filter((item) => item.title);

  return (
    <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-5 sm:p-6 rounded-2xl shadow-sm space-y-5">
      <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-white">
        My wishlist {wishlist.length > 0 && <span className="text-stone-500 dark:text-stone-400 font-normal">({wishlist.length})</span>}
      </h2>

      {!currentUser && wishlist.length > 0 && (
        <p className="text-sm text-stone-600 dark:text-stone-300">
          This list is saved in this browser only.{" "}
          <Link to="/account?next=/wishlist" className="font-semibold underline">Sign in</Link> to keep it in your account.
        </p>
      )}

      {status === "error" && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          We couldn't load your wishlist.{" "}
          <button type="button" onClick={load} className="underline font-semibold cursor-pointer">Try again</button>
        </p>
      )}

      {status === "loading" && items.length === 0 && (
        <p role="status" className="flex items-center gap-2 py-8 text-sm text-stone-500">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading your wishlist…
        </p>
      )}

      {status === "ready" && items.length === 0 && (
        <div className="py-12 text-center space-y-3">
          <Heart className="w-9 h-9 mx-auto text-stone-300 dark:text-stone-600" />
          <p className="text-sm text-stone-500 dark:text-stone-400">Nothing saved yet. Tap the heart on a product to keep it here.</p>
          <Link to="/shop" className="inline-block px-4 py-2.5 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-bold text-xs">
            Browse products
          </Link>
        </div>
      )}

      {items.length > 0 && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => (
            <WishlistItem
              key={item.variantId}
              item={item}
              busy={busyId === item.variantId}
              onMove={run(moveToCart)}
              onRemove={run((i) => removeFromWishlist(i.variantId))}
            />
          ))}
        </ul>
      )}
    </div>
  );
};

// /wishlist: works signed in or out.
export const WishlistPage = () => (
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
    <Wishlist />
  </div>
);
