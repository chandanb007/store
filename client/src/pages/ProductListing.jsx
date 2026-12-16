import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2, Search } from 'lucide-react';
import { ProductCard } from '../components/ProductCard.jsx';
import Pagination from './common/Pagination.jsx';
import { getPublicProducts } from '../services/public/productService.js';

const PAGE_SIZE = 12;
const SORTS = [['newest', 'Newest first'], ['rating', 'Top rated'], ['price-low', 'Price: low to high'], ['price-high', 'Price: high to low']];

const field = 'w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100';

// Filters live in the URL, so links, refresh and the back button all work.
export const ProductListing = () => {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);

  const get = (key) => params.get(key) ?? '';
  const query = params.toString();
  const sort = SORTS.some(([key]) => key === get('sort')) ? get('sort') : 'newest';

  useEffect(() => {
    let current = true;
    setStatus('loading');
    getPublicProducts({ ...Object.fromEntries(new URLSearchParams(query)), pageSize: PAGE_SIZE })
      .then((r) => {
        if (!current) return;
        setData(r.data.data);
        setStatus('ready');
      })
      .catch(() => current && setStatus('error'));
    return () => {
      current = false;
    };
  }, [query, attempt]);

  // Any new filter starts again from the first page.
  const change = (changes) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries({ page: '', ...changes })) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  };

  const submit = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    change({ search: form.get('search').trim(), minPrice: form.get('minPrice'), maxPrice: form.get('maxPrice') });
  };

  const categories = data?.categories ?? [];
  const products = data?.products ?? [];
  const total = data?.pagination.total ?? 0;
  const category = categories.find((c) => [String(c.id), c.name.toLowerCase()].includes(get('category').toLowerCase()));
  const filtered = ['search', 'category', 'minPrice', 'maxPrice'].some(get);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grid lg:grid-cols-[15rem_1fr] gap-8 items-start">
      <aside className="space-y-6">
        {/* key: refill the boxes when the filters change elsewhere */}
        <form key={query} onSubmit={submit} className="space-y-4">
          <label className="block text-sm font-semibold text-stone-700 dark:text-stone-200">
            Search
            <input type="search" name="search" defaultValue={get('search')} placeholder="Product name" className={`${field} mt-1 font-normal`} />
          </label>
          <fieldset>
            <legend className="text-sm font-semibold text-stone-700 dark:text-stone-200 mb-1">Price (₹)</legend>
            <div className="flex items-center gap-2 text-sm text-stone-500">
              <input type="number" min="0" name="minPrice" defaultValue={get('minPrice')} placeholder="Min" aria-label="Lowest price" className={field} />
              to
              <input type="number" min="0" name="maxPrice" defaultValue={get('maxPrice')} placeholder="Max" aria-label="Highest price" className={field} />
            </div>
          </fieldset>
          <button type="submit" className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 px-4 py-2.5 text-sm font-bold cursor-pointer">
            <Search className="w-4 h-4" /> Apply
          </button>
        </form>

        {/* Small screens: a menu, so the products aren't pushed below a long list */}
        {categories.length > 0 && (
          <label className="block lg:hidden text-sm font-semibold text-stone-700 dark:text-stone-200">
            Category
            <select value={category?.id ?? ''} onChange={(e) => change({ category: e.target.value })} className={`${field} mt-1 font-normal`}>
              <option value="">All products</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.count})</option>)}
            </select>
          </label>
        )}
        {categories.length > 0 && (
          <nav aria-label="Categories" className="hidden lg:block space-y-1">
            <h2 className="text-sm font-semibold text-stone-700 dark:text-stone-200 mb-2">Category</h2>
            {[{ id: '', name: 'All products' }, ...categories].map((c) => {
              const active = c.id === (category?.id ?? '');
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => change({ category: String(c.id) })}
                  className={`w-full flex justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm cursor-pointer ${active ? 'bg-gold-500 text-stone-950 font-semibold' : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'}`}
                >
                  {c.name} {c.count != null && <span className="tabular-nums">{c.count}</span>}
                </button>
              );
            })}
          </nav>
        )}
      </aside>

      <div className="min-w-0 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100">{category?.name ?? 'All products'}</h1>
            <p role="status" className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
              {status === 'loading' ? <><Loader2 className="w-4 h-4 animate-spin" /> Loading…</> : status === 'ready' && `${total} product${total === 1 ? '' : 's'}${get('search') ? ` for "${get('search')}"` : ''}`}
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300 whitespace-nowrap">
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
            {filtered && <button type="button" onClick={() => setParams({})} className="underline font-semibold cursor-pointer">Clear filters</button>}
          </div>
        )}
        {status !== 'error' && products.length > 0 && (
          <div className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6 ${status === 'loading' ? 'opacity-60' : ''}`}>
            {products.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
        {status === 'ready' && data.pagination.totalPages > 1 && (
          <Pagination
            currentPage={data.pagination.page}
            totalPages={data.pagination.totalPages}
            totalItems={total}
            pageSize={PAGE_SIZE}
            onPageChange={(page) => {
              change({ page: String(page) });
              window.scrollTo(0, 0);
            }}
          />
        )}
      </div>
    </div>
  );
};
