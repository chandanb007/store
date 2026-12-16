import React, { useEffect, useMemo, useState } from 'react';
import { photo } from "../utils/photo.js";
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Heart, Loader2, Minus, Package, Plus, ShoppingBag } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { ProductReviews } from '../components/ProductReviews.jsx';
import { Stars } from '../components/Stars.jsx';
import { getPublicProduct, getPublicProducts } from '../services/public/productService.js';

const MAX_QTY = 99; // the cart's limit per item

const rupees = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`;

const optionValues = (variant) =>
  (variant.variantValues ?? [])
    .filter((v) => v.value)
    .map((v) => ({ type: v.value.variantType?.name ?? 'Option', value: v.value.value }));
const valueOf = (variant, type) => optionValues(variant).find((v) => v.type === type)?.value;

const imagesOf = (media) =>
  [...(media ?? [])].sort((a, b) => b.isPrimary - a.isPrimary || a.sortOrder - b.sortOrder).map((m) => m.media?.url).filter(Boolean);

// [{ type: "Size", values: ["M", "L"] }, ...], or null when the options don't
// form a clean set (missing or repeated combinations), to list them one by one.
const groupOptions = (variants) => {
  const types = [...new Set(variants.flatMap((v) => optionValues(v).map((o) => o.type)))];
  const combos = variants.map((v) => types.map((t) => valueOf(v, t)));
  const complete = types.length > 0 && combos.every((c) => c.every((x) => x != null));
  const unique = new Set(combos.map((c) => JSON.stringify(c))).size === variants.length;
  if (!complete || !unique) return null;
  return types.map((type) => ({ type, values: [...new Set(variants.map((v) => valueOf(v, type)))] }));
};

// The option to switch to when a value is picked: has that value, keeps as
// many of the other choices as possible, and is in stock if there's a choice.
const bestMatch = (variants, current, type, value) => {
  const score = (v) =>
    optionValues(v).filter((o) => o.type !== type && valueOf(current, o.type) === o.value).length * 2 + (v.qty > 0 ? 1 : 0);
  return variants.filter((v) => valueOf(v, type) === value).sort((a, b) => score(b) - score(a))[0];
};

const choice = (selected, inStock) =>
  `px-3.5 py-2 rounded-lg border text-sm font-semibold cursor-pointer ${
    selected
      ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900'
      : 'border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-stone-500'
  } ${inStock ? '' : 'line-through opacity-60'}`;

const Message = ({ children }) => (
  <div className="max-w-7xl mx-auto px-4 py-28 text-center space-y-4 text-stone-600 dark:text-stone-300">{children}</div>
);

const Gallery = ({ images, title }) => {
  const [index, setIndex] = useState(0);
  const image = images[index] ?? images[0];
  return (
    <div className="space-y-3">
      <div className="aspect-square rounded-2xl overflow-hidden bg-stone-100 dark:bg-stone-800 flex items-center justify-center">
        {image ? <img src={photo(image, 1600)} alt={title} className="w-full h-full object-contain" /> : <Package className="w-14 h-14 text-stone-400" />}
      </div>
      {images.length > 1 && (
        <div className="flex gap-2.5 overflow-x-auto p-1">
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Show picture ${i + 1} of ${images.length}`}
              aria-pressed={src === image}
              className={`w-18 h-18 shrink-0 rounded-lg overflow-hidden cursor-pointer ring-2 ${src === image ? 'ring-stone-900 dark:ring-stone-100' : 'ring-transparent opacity-70 hover:opacity-100'}`}
            >
              <img src={photo(src, 240)} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const ProductView = ({ product, summary }) => {
  const { addToCart, toggleWishlist, wishlist, addNotification, currentUser } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);

  const variants = product.variants;
  // The chosen option lives in the URL, so a link can open a certain one.
  const variant =
    variants.find((v) => String(v.id) === searchParams.get('option')) ?? variants.find((v) => v.qty > 0) ?? variants[0];
  const groups = useMemo(() => groupOptions(variants), [variants]);

  const choose = (next) => {
    const params = new URLSearchParams(searchParams);
    params.set('option', next.id);
    setSearchParams(params, { replace: true, preventScrollReset: true });
    setQuantity(1);
  };

  const images = [...new Set([...imagesOf(variant?.productMedia), ...imagesOf(product.productMedia)])];
  const stock = variant?.qty ?? 0;
  const limit = Math.min(stock, MAX_QTY);
  const onSale = variant?.discountedPrice > 0 && variant.discountedPrice < variant.price;
  const price = variant?.discountedPrice ?? variant?.price;
  const saved = Boolean(variant) && wishlist.some((item) => item.variantId === variant.id);
  const details = [['Material', variant?.material], ['Style', variant?.style], ['SKU', variant?.sku]].filter(([, value]) => value);

  const add = async (buyNow) => {
    setBusy(true);
    const added = await addToCart(product, quantity, variant);
    setBusy(false);
    if (!added) return; // addToCart has said why
    if (buyNow) navigate('/checkout');
    else if (currentUser) addNotification('success', `${product.title} added to your cart.`);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-12 items-start">
      <Gallery key={variant?.id} images={images} title={product.title} />

      <div className="space-y-6">
        <div className="space-y-2">
          {product.category?.name && <p className="text-sm text-stone-500 dark:text-stone-400">{product.category.name}</p>}
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100 break-words">{product.title}</h1>
          {summary.reviewCount > 0 && (
            <a href="#reviews" className="inline-flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300 hover:underline">
              <Stars rating={summary.rating} /> {summary.rating} ({summary.reviewCount} review{summary.reviewCount === 1 ? '' : 's'})
            </a>
          )}
        </div>

        {!variant ? (
          <p className="text-sm font-semibold text-stone-600 dark:text-stone-300">This product isn't available to buy right now.</p>
        ) : (
          <>
            <div className="space-y-1">
              <p className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
                <span className="text-3xl font-bold text-stone-900 dark:text-white">{rupees(price)}</span>
                {onSale && (
                  <>
                    <s className="text-lg text-stone-500 dark:text-stone-400">{rupees(variant.price)}</s>
                    <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      {Math.round((1 - variant.discountedPrice / variant.price) * 100)}% off
                    </span>
                  </>
                )}
              </p>
              <p role="status" className={`text-sm font-semibold ${stock <= 0 ? 'text-red-600 dark:text-red-400' : stock <= 5 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                {stock <= 0 ? 'Out of stock' : stock <= 5 ? `Only ${stock} left` : 'In stock'}
              </p>
            </div>

            {groups
              ? groups.map(({ type, values }) => (
                  <div key={type} role="group" aria-label={type} className="space-y-2">
                    <p className="text-sm text-stone-600 dark:text-stone-300">
                      {type}: <span className="font-semibold text-stone-900 dark:text-stone-100">{valueOf(variant, type)}</span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {values.map((value) => {
                        const match = bestMatch(variants, variant, type, value);
                        const selected = valueOf(variant, type) === value;
                        return (
                          <button key={value} type="button" aria-pressed={selected} onClick={() => choose(selected ? variant : match)} className={choice(selected, (selected ? variant : match).qty > 0)}>
                            {value}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              : variants.length > 1 && (
                  <div role="group" aria-label="Options" className="space-y-2">
                    <p className="text-sm text-stone-600 dark:text-stone-300">Options</p>
                    <div className="flex flex-wrap gap-2">
                      {variants.map((v) => (
                        <button key={v.id} type="button" aria-pressed={v.id === variant.id} onClick={() => choose(v)} className={choice(v.id === variant.id, v.qty > 0)}>
                          {optionValues(v).map((o) => o.value).join(' / ') || v.sku}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

            {stock > 0 && (
              <div className="flex items-center gap-3 text-sm text-stone-600 dark:text-stone-300">
                Quantity
                <div className="flex items-center rounded-lg border border-stone-300 dark:border-stone-700">
                  <button type="button" aria-label="Decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)} className="p-2.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                    <Minus className="w-4 h-4" />
                  </button>
                  <span aria-live="polite" className="w-9 text-center font-semibold tabular-nums text-stone-900 dark:text-stone-100">{quantity}</span>
                  <button type="button" aria-label="Increase quantity" disabled={quantity >= limit} onClick={() => setQuantity(quantity + 1)} className="p-2.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              {stock > 0 && (
                <>
                  <button type="button" onClick={() => add(false)} disabled={busy} className="flex-1 min-w-36 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-stone-900 dark:border-stone-100 text-stone-900 dark:text-stone-100 text-sm font-bold cursor-pointer disabled:opacity-60 disabled:cursor-wait">
                    <ShoppingBag className="w-4 h-4" /> Add to cart
                  </button>
                  <button type="button" onClick={() => add(true)} disabled={busy} className="flex-1 min-w-36 px-4 py-3 rounded-xl bg-gold-500 hover:bg-gold-600 text-stone-950 text-sm font-bold cursor-pointer disabled:opacity-60 disabled:cursor-wait">
                    Buy now
                  </button>
                </>
              )}
              <button type="button" onClick={() => toggleWishlist(product, variant)} aria-pressed={saved} className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-stone-300 dark:border-stone-700 text-sm font-semibold text-stone-700 dark:text-stone-200 cursor-pointer">
                <Heart className={`w-4 h-4 ${saved ? 'fill-rose-500 text-rose-500' : ''}`} /> {saved ? 'Saved' : 'Save'}
              </button>
            </div>
          </>
        )}

        {product.description && (
          <section className="pt-6 border-t border-stone-200 dark:border-stone-800 space-y-2">
            <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">Description</h2>
            <p className="text-sm leading-relaxed whitespace-pre-line break-words text-stone-600 dark:text-stone-300">{product.description}</p>
          </section>
        )}
        {details.length > 0 && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
            {details.map(([label, value]) => (
              <React.Fragment key={label}>
                <dt className="text-stone-500 dark:text-stone-400">{label}</dt>
                <dd className="text-stone-800 dark:text-stone-200 break-words">{value}</dd>
              </React.Fragment>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
};

// /product/:id takes the product's slug or its id, and ?option=<variant id>.
export const ProductDetail = () => {
  const { id } = useParams();
  const [state, setState] = useState({ status: 'loading' });
  const [related, setRelated] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    let current = true;
    setState({ status: 'loading' });
    setRelated([]);
    setSummary(null);
    (async () => {
      try {
        const product = (await getPublicProduct(id)).data.data;
        if (!current) return;
        setState({ status: 'ready', product });
        const more = await getPublicProducts({ category: product.categoryId, pageSize: 5 }).catch(() => null);
        if (current) setRelated((more?.data.data.products ?? []).filter((p) => p.id !== product.id).slice(0, 4));
      } catch (error) {
        if (current) setState({ status: error.response?.status === 404 ? 'missing' : 'error' });
      }
    })();
    return () => {
      current = false;
    };
  }, [id, attempt]);

  if (state.status === 'loading') {
    return <Message><p role="status" className="inline-flex items-center gap-2 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Loading product…</p></Message>;
  }
  if (state.status === 'missing') {
    return (
      <Message>
        <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-white">Product not found</h1>
        <p className="text-sm">It may have been removed, or the link may be wrong.</p>
        <Link to="/shop" className="inline-block px-4 py-2.5 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-bold text-xs">Browse products</Link>
      </Message>
    );
  }
  if (state.status === 'error') {
    return (
      <Message>
        <p role="alert" className="text-sm">
          We couldn't load this product.{' '}
          <button type="button" onClick={() => setAttempt(attempt + 1)} className="underline font-semibold cursor-pointer">Try again</button>
        </p>
      </Message>
    );
  }

  const { product } = state;
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-14">
      <ProductView key={product.id} product={product} summary={summary ?? product} />
      <ProductReviews key={`reviews-${product.id}`} productId={product.id} onSummary={setSummary} />
      {related.length > 0 && (
        <section className="space-y-5">
          <h2 className="font-serif text-xl font-bold text-stone-900 dark:text-stone-100">More in {product.category?.name}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {related.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}
    </div>
  );
};
