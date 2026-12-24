import React, { useState, useEffect } from 'react';
import { photo } from "../utils/photo.js";
import { Link } from 'react-router-dom';
import { useApp } from '../contexts/AppContext.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { CategoryPicture } from '../components/CategoryPicture.jsx';
import { Stars } from '../components/Stars.jsx';
import { getPublicProducts } from '../services/public/productService.js';
import { getRecentReviews } from '../services/public/reviewService.js';
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, FileText, Pause, Play, Truck } from 'lucide-react';

// Backdrop for the first slide only. Everything else on this page comes from
// the store, and sections with nothing to show are left out.
const STORE_PHOTO = 'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&q=80&w=1200';

// True of this store: see reviewService (delivered orders only), the tracking
// page and the invoice download.
const FEATURES = [
  { icon: BadgeCheck, title: 'Reviews from real buyers', text: 'Only customers whose order was delivered can review a product.' },
  { icon: Truck, title: 'Track your order', text: 'Follow each order from your account until it arrives.' },
  { icon: FileText, title: 'Invoice for every order', text: 'Download it from your order history at any time.' },
];

const SectionHead = ({ title, text, to, link }) => (
  <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 mb-5 sm:mb-6">
    <div className="space-y-1">
      <h2 className="section-title">{title}</h2>
      {text && <p className="text-sm text-stone-600 dark:text-stone-400">{text}</p>}
    </div>
    {to && <Link to={to} className="text-link inline-flex items-center gap-1.5 text-sm py-2">{link} <ArrowRight className="w-4 h-4" /></Link>}
  </div>
);

const Products = ({ products }) => (
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
    {products.map((p) => <ProductCard key={p.id} product={p} />)}
  </div>
);

const heroButton = 'w-11 h-11 rounded-full flex items-center justify-center bg-stone-950/60 text-white hover:bg-stone-950 transition-colors duration-200';

export const Home = () => {
  const { categories, themeConfig } = useApp();
  const [shop, setShop] = useState(null);
  const [topRated, setTopRated] = useState([]);
  const [reviews, setReviews] = useState(null); // null until loaded
  const [failed, setFailed] = useState(false);
  const [currentSlide, setCurrentSlide] = useState(0);
  // Slides move on by themselves unless paused, being read, or the visitor prefers less motion.
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [held, setHeld] = useState(false);

  const load = () => {
    setFailed(false);
    getPublicProducts({ sort: 'newest', pageSize: 8 })
      .then((r) => setShop(r.data.data))
      .catch(() => setFailed(true));
    getPublicProducts({ sort: 'rating', pageSize: 4 })
      .then((r) => setTopRated(r.data.data.products.filter((p) => p.reviewCount > 0)))
      .catch(() => {});
    getRecentReviews().then((r) => setReviews(r.data.data)).catch(() => {});
  };
  useEffect(load, []);

  const products = shop?.products ?? [];
  const newest = products.slice(0, 4);

  // The store itself, then its newest products that have a picture.
  const slides = [
    {
      image: STORE_PHOTO,
      tagline: themeConfig?.logoSubtext,
      title: themeConfig?.logoText,
      subtitle: themeConfig?.tagline,
      buttonText: 'Shop now',
      link: '/shop',
    },
    ...products.filter((p) => p.image).slice(0, 3).map((p) => ({
      image: p.image,
      tagline: p.category?.name,
      title: p.title,
      subtitle: p.description,
      buttonText: 'View product',
      link: `/product/${encodeURIComponent(p.slug)}`,
    })),
  ];
  const slide = slides[currentSlide] ?? slides[0];

  // The counts are of the products on sale in each category.
  const categoryTiles = (categories.categories || []).slice(0, 8).map((category) => ({
    ...category,
    ...(shop?.categories ?? []).find((c) => c.id === category.id),
  }));

  useEffect(() => {
    if (slides.length < 2 || paused || held) return undefined;
    const timer = setInterval(() => setCurrentSlide((prev) => (prev + 1) % slides.length), 7000);
    return () => clearInterval(timer);
  }, [slides.length, paused, held]);
  const move = (step) => setCurrentSlide((currentSlide + step + slides.length) % slides.length);

  return (
    <div className="space-y-12 sm:space-y-16 pb-4">
      {/* The slides change, so the page's heading isn't one of them. */}
      <h1 className="sr-only">{[themeConfig?.logoText, themeConfig?.tagline].filter(Boolean).join(' — ')}</h1>

      <section
        aria-roledescription="carousel"
        aria-label="Highlights"
        onMouseEnter={() => setHeld(true)}
        onMouseLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
        className="relative h-[26rem] sm:h-[30rem] lg:h-[34rem] bg-stone-900 overflow-hidden"
      >
        {slides.map(({ image }, i) => (
          <img
            key={image}
            src={photo(image, 1600)}
            alt=""
            fetchPriority={i === 0 ? 'high' : 'low'}
            loading={i === 0 ? 'eager' : 'lazy'}
            referrerPolicy="no-referrer"
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${i === currentSlide ? 'opacity-100' : 'opacity-0'}`}
          />
        ))}
        <div className="absolute inset-0 bg-gradient-to-r from-stone-950/85 via-stone-950/60 to-stone-950/15" />
        <div className="page relative h-full flex flex-col justify-center items-start gap-4 pb-14 text-white">
          {slide.tagline && <p className="text-sm font-semibold text-gold-300 capitalize">{slide.tagline}</p>}
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight max-w-2xl break-words line-clamp-3">{slide.title}</h2>
          {slide.subtitle && <p className="text-base sm:text-lg leading-relaxed text-stone-100 max-w-xl break-words line-clamp-3">{slide.subtitle}</p>}
          <Link to={slide.link} className="btn-primary mt-2 px-7">{slide.buttonText} <ArrowRight className="w-4 h-4" /></Link>
        </div>
        {slides.length > 1 && (
          <div className="absolute bottom-4 inset-x-0">
            <div className="page flex items-center gap-2">
              <button type="button" onClick={() => move(-1)} aria-label="Previous slide" className={heroButton}><ChevronLeft className="w-5 h-5" /></button>
              <button type="button" onClick={() => move(1)} aria-label="Next slide" className={heroButton}><ChevronRight className="w-5 h-5" /></button>
              <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play slides' : 'Pause slides'} className={heroButton}>
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
              <span className="ml-1 px-2 py-1 rounded-md bg-stone-950/60 text-sm tabular-nums text-white">{slides.indexOf(slide) + 1} / {slides.length}</span>
            </div>
          </div>
        )}
      </section>

      {failed && (
        <p role="alert" className="px-4 text-center text-sm text-red-600 dark:text-red-400">
          We couldn't load the products.{' '}
          <button type="button" onClick={load} className="underline font-semibold">Try again</button>
        </p>
      )}

      {categoryTiles.length > 0 && (
        <section className="page">
          <SectionHead title="Shop by category" to="/shop" link="See all products" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
            {categoryTiles.map((cat) => (
              <Link key={cat.id} to={`/category/${encodeURIComponent(cat.slug)}`} className="card group overflow-hidden transition-shadow duration-200 hover:shadow-lg">
                <div className="aspect-[4/3] overflow-hidden bg-stone-100 dark:bg-stone-800 flex items-center justify-center">
                  <CategoryPicture image={cat.image} className="transition-transform duration-300 group-hover:scale-[1.03]" />
                </div>
                <div className="p-3 sm:p-4">
                  <h3 className="text-sm sm:text-base font-semibold text-stone-900 dark:text-stone-100 truncate capitalize">{cat.name}</h3>
                  {shop && <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400">{cat.count ? `${cat.count} product${cat.count === 1 ? '' : 's'}` : 'Coming soon'}</p>}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {newest.length > 0 && (
        <section className="page">
          <SectionHead title="New arrivals" to="/shop" link="See all new products" />
          <Products products={newest} />
        </section>
      )}

      {topRated.length > 0 && (
        <section className="page">
          <SectionHead title="Top rated" text="The products our customers score highest." to="/shop?sort=rating" link="See all top rated" />
          <Products products={topRated} />
        </section>
      )}

      <section aria-label="Why shop here" className="page">
        <div className="card grid md:grid-cols-3 gap-6 p-5 sm:p-8">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex items-start gap-3">
              <Icon aria-hidden="true" className="w-6 h-6 shrink-0 text-gold-700 dark:text-gold-400" />
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">{title}</h2>
                <p className="text-sm text-stone-600 dark:text-stone-400">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {reviews && (
        <section className="page">
          <SectionHead title="What customers say" text={reviews.length > 0 ? 'The latest reviews from customers who received their order.' : undefined} />
          {reviews.length === 0 && (
            <div className="card p-8 text-center space-y-3">
              <p className="font-semibold text-stone-900 dark:text-stone-100">Be the first to share your feedback</p>
              <p className="text-sm text-stone-600 dark:text-stone-300">Once your order is delivered, open the product and tell other shoppers what you think.</p>
              <Link to="/account?tab=orders" className="btn-outline capitalize">Go to my orders</Link>
            </div>
          )}
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
            {reviews.map((t) => (
              <figure key={t.id} className="card p-5 sm:p-6 flex flex-col gap-4">
                <Stars rating={t.rating} />
                <blockquote className="text-sm leading-relaxed text-stone-700 dark:text-stone-300 whitespace-pre-line break-words line-clamp-6">{t.comment}</blockquote>
                <figcaption className="mt-auto pt-4 border-t border-stone-200 dark:border-stone-800 text-sm flex items-center gap-3">
                  <Avatar photo={t.photo} className="w-10 h-10" />
                  <span className="min-w-0">
                  <span className="block font-semibold text-stone-900 dark:text-stone-100 capitalize">{t.author}</span>
                  <Link to={`/product/${t.product.id}#reviews`} className="text-link capitalize">{t.product.title}</Link>
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
