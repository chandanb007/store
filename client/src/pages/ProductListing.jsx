import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Loader2, Search, SlidersHorizontal } from 'lucide-react';
import { ProductCard } from '../components/ProductCard.jsx';
import Pagination from './common/Pagination.jsx';
import { photo } from '../utils/photo.js';
import { useApp } from '../contexts/AppContext.jsx';
import { getPublicProducts } from '../services/public/productService.js';

const PAGE_SIZE = 12;
const SORTS = [['newest', 'Newest first'], ['rating', 'Top rated'], ['price-low', 'Price: low to high'], ['price-high', 'Price: high to low']];

const field = 'w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 min-h-11 px-3 py-2 text-sm text-stone-900 dark:text-stone-100';

// Filters live in the URL, so links, refresh and the back button all work.
// The category is in the path, /category/home-living. Older links have
// /shop?category=3, which still works.
export const ProductListing = () => {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { categories: menu } = useApp();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [showFilters, setShowFilters] = useState(false); // on small screens only

  const get = (key) => params.get(key) ?? '';
  const query = params.toString();
  const wanted = (slug ?? get('category')).toLowerCase();
  const sort = SORTS.some(([key]) => key === get('sort')) ? get('sort') : 'newest';

  useEffect(() => {
    let current = true;
    setStatus('loading');
    getPublicProducts({ ...Object.fromEntries(new URLSearchParams(query)), category: wanted, pageSize: PAGE_SIZE })
      .then((r) => {
        if (!current) return;
        setData(r.data.data);
        setStatus('ready');
      })
      .catch(() => current && setStatus('error'));
    return () => {
      current = false;
    };
  }, [query, wanted, attempt]);
  // A new address scrolls up by itself, a new page of the same list doesn't.
  useEffect(() => { window.scrollTo(0, 0); }, [params.get('page')]);

  const submit = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    change({ search: form.get('search').trim(), minPrice: form.get('minPrice'), maxPrice: form.get('maxPrice') });
  };

  const categories = data?.categories ?? [];
  const products = data?.products ?? [];
  const total = data?.pagination.total ?? 0;
  // From the menu too, so a category without products still has its name.
  const isWanted = (c) => [String(c.id), c.name.toLowerCase(), c.slug].includes(wanted);
  const category = wanted ? categories.find(isWanted) ?? (menu.categories ?? []).find(isWanted) : undefined;
  const picture = category?.image;
  const filtered = Boolean(wanted) || ['search', 'minPrice', 'maxPrice'].some(get);

  // Any new filter starts again from the first page.
  const hrefFor = (changes) => {
    const next = new URLSearchParams(params);
    const { category: chosen = category?.slug ?? wanted, ...others } = changes;
    for (const [key, value] of Object.entries({ page: '', ...others, category: '' })) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return `${chosen ? `/category/${encodeURIComponent(chosen)}` : '/shop'}${next.size ? `?${next}` : ''}`;
  };
  const change = (changes) => navigate(hrefFor(changes));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grid lg:grid-cols-[15rem_1fr] gap-8 items-start">
      <button type="button" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters} aria-controls="shop-filters" className="btn-outline lg:hidden -mb-4">
        <SlidersHorizontal className="w-4 h-4" /> {showFilters ? 'Hide filters' : 'Search and filter'}
      </button>
      <aside id="shop-filters" className={`space-y-6 lg:block ${showFilters ? '' : 'hidden'}`}>
        {/* key: refill the boxes when the filters change elsewhere */}
        <form key={query} onSubmit={submit} className="space-y-4">
          <label className="block text-sm font-semibold text-stone-700 dark:text-stone-200 capitalize">
            Search
            <input type="search" name="search" defaultValue={get('search')} placeholder="Product name" className={`${field} mt-1 font-normal`} />
          </label>
          <fieldset>
            <legend className="text-sm font-semibold text-stone-700 dark:text-stone-200 mb-1">Price (₹)</legend>
            <div className="flex items-center gap-2 text-sm text-stone-500 dark:text-stone-400">
              <input type="number" min="0" name="minPrice" defaultValue={get('minPrice')} placeholder="Min" aria-label="Lowest price" className={field} />
              to
              <input type="number" min="0" name="maxPrice" defaultValue={get('maxPrice')} placeholder="Max" aria-label="Highest price" className={field} />
            </div>
          </fieldset>
          <button type="submit" className="btn-outline w-full">
            <Search className="w-4 h-4" /> Apply
          </button>
        </form>

        {/* Small screens: a menu, so the products aren't pushed below a long list */}
        {categories.length > 0 && (
          <label className="block lg:hidden text-sm font-semibold text-stone-700 dark:text-stone-200 capitalize">
            Category
            <select value={category?.slug ?? ''} onChange={(e) => change({ category: e.target.value })} className={`${field} mt-1 font-normal`}>
              <option value="">All products</option>
              {categories.map((c) => <option className="capitalize" key={c.id} value={c.slug}>{c.name} ({c.count})</option>)}
            </select>
          </label>
        )}
        {categories.length > 0 && (
          <nav aria-label="Categories" className="hidden lg:block space-y-1">
            <h2 className="text-sm font-semibold text-stone-700 dark:text-stone-200 mb-2">Category</h2>
            {[{ id: '', slug: '', name: 'All products' }, ...categories].map((c) => {
              const active = c.id === (category?.id ?? '');
              return (
                <Link
                  key={c.id}
                  to={hrefFor({ category: c.slug })}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm cursor-pointer ${active ? 'bg-stone-200 dark:bg-stone-800 text-stone-950 dark:text-white font-semibold' : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'}`}
                >
                  {c.name} {c.count != null && <span className="tabular-nums">{c.count}</span>}
                </Link>
              );
            })}
          </nav>
        )}
      </aside>

      <div className="min-w-0 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {picture && <img src={photo(picture, 240)} alt="" className="w-20 aspect-[4/3] shrink-0 rounded-xl object-cover" />}
            <div className="min-w-0">
            <h1 className="page-title">{category?.name ?? (wanted && status === 'ready' ? 'Category not found' : 'All products')}</h1>
            <p role="status" className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
              {status === 'loading' ? <><Loader2 className="w-4 h-4 animate-spin" /> Loading…</> : status === 'ready' && `${total} product${total === 1 ? '' : 's'}${get('search') ? ` for "${get('search')}"` : ''}`}
            </p>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300 whitespace-nowrap capitalize">
            Sort by
            <select value={sort} onChange={(e) => change({ sort: e.target.value })} className={field}>
              {SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </div>

        {status === 'error' && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            We couldn't load the products.{' '}
            <button type="button" onClick={() => setAttempt(attempt + 1)} className="underline font-semibold cursor-pointer">Try again</button>
          </p>
        )}
        {status === 'ready' && products.length === 0 && (
          <div className="py-16 text-center space-y-3 text-sm text-stone-600 dark:text-stone-300">
            <p>{filtered ? 'No products match your filters.' : 'No products yet. Please check back soon.'}</p>
            {filtered && <button type="button" onClick={() => navigate('/shop')} className="underline font-semibold cursor-pointer">Clear filters</button>}
          </div>
        )}
        {status === 'loading' && !data && (
          <div aria-hidden="true" className="grid grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-6 animate-pulse">
            {[1, 2, 3, 4, 5, 6].map((n) => <div key={n} className="aspect-[3/4] rounded-2xl bg-stone-200 dark:bg-stone-800" />)}
          </div>
        )}
        {status !== 'error' && products.length > 0 && (
          <div className={`grid grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-6 ${status === 'loading' ? 'opacity-60' : ''}`}>
            {products.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
        {status === 'ready' && data.pagination.totalPages > 1 && (
          <Pagination
            currentPage={data.pagination.page}
            totalPages={data.pagination.totalPages}
            totalItems={total}
            pageSize={PAGE_SIZE}
            hrefFor={(page) => hrefFor({ page: page > 1 ? String(page) : '' })}
          />
        )}
      </div>
    </div>
  );
};
