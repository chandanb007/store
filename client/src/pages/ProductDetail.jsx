import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Heart, ShoppingBag } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import { Gallery, imagesOf } from '../components/Gallery.jsx';
import { OptionPicker } from '../components/OptionPicker.jsx';
import { Price } from '../components/Price.jsx';
import { QuantityStepper } from '../components/QuantityStepper.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { ProductReviews } from '../components/ProductReviews.jsx';
import { Stars } from '../components/Stars.jsx';
import { getPublicProduct, getPublicProducts } from '../services/public/productService.js';

const MAX_QTY = 99; // the cart's limit per item

const Message = ({ children }) => (
  <div className="max-w-7xl mx-auto px-4 py-28 text-center space-y-4 text-stone-600 dark:text-stone-300">{children}</div>
);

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

  const choose = (next) => {
    const params = new URLSearchParams(searchParams);
    params.set('option', next.id);
    setSearchParams(params, { replace: true, preventScrollReset: true });
    setQuantity(1);
  };

  const images = [...new Set([...imagesOf(variant?.productMedia), ...imagesOf(product.productMedia)])];
  const stock = variant?.qty ?? 0;
  const limit = Math.min(stock, MAX_QTY);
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
          {product.category && (
            <nav aria-label="Breadcrumb" className="flex flex-wrap gap-x-2 text-sm text-stone-500 dark:text-stone-400">
              <Link to="/" className="hover:underline">Home</Link>
              <span aria-hidden="true">/</span>
              <Link to={`/category/${encodeURIComponent(product.category.slug)}`} className="hover:underline capitalize">{product.category.name}</Link>
            </nav>
          )}
          <h1 className="page-title break-words capitalize">{product.title}</h1>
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
              <Price price={variant.discountedPrice ?? variant.price} was={variant.price} className="text-3xl" />
              <p role="status" className={`text-sm font-semibold ${stock <= 0 ? 'text-red-600 dark:text-red-400' : stock <= 5 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                {stock <= 0 ? 'Out of stock' : stock <= 5 ? `Only ${stock} left` : 'In stock'}
              </p>
            </div>

            <OptionPicker variants={variants} variant={variant} onChoose={choose} />

            {stock > 0 && (
              <div className="flex items-center gap-3 text-sm text-stone-600 dark:text-stone-300">
                Quantity
                <QuantityStepper quantity={quantity} max={limit} onChange={setQuantity} />
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              {stock > 0 && (
                <>
                  <button type="button" onClick={() => add(false)} disabled={busy} className="btn-outline flex-1 min-w-36">
                    <ShoppingBag className="w-4 h-4" /> Add to cart
                  </button>
                  <button type="button" onClick={() => add(true)} disabled={busy} className="btn-primary flex-1 min-w-36">
                    Buy now
                  </button>
                </>
              )}
              <button type="button" onClick={() => toggleWishlist(product, variant)} aria-pressed={saved} className="btn-outline">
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
    return (
      <div role="status" className="page py-8 grid md:grid-cols-2 gap-8 lg:gap-12 animate-pulse">
        <span className="sr-only">Loading product…</span>
        <div className="aspect-square rounded-2xl bg-stone-200 dark:bg-stone-800" />
        <div className="space-y-5">
          {['w-1/3 h-4', 'w-3/4 h-8', 'w-1/2 h-8', 'w-full h-12', 'w-full h-24'].map((size) => <div key={size} className={`${size} rounded-lg bg-stone-200 dark:bg-stone-800`} />)}
        </div>
      </div>
    );
  }
  if (state.status === 'missing') {
    return (
      <Message>
        <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-white">Product not found</h1>
        <p className="text-sm">It may have been removed, or the link may be wrong.</p>
        <Link to="/shop" className="btn-primary capitalize">Browse products</Link>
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
          <h2 className="section-title">More in {product.category?.name}</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
            {related.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}
    </div>
  );
};
