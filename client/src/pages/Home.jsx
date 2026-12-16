import React, { useState, useEffect } from 'react';
import { photo } from "../utils/photo.js";
import { Link } from 'react-router-dom';
import { useApp } from '../contexts/AppContext.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { Stars } from '../components/Stars.jsx';
import { getPublicProducts } from '../services/public/productService.js';
import { getRecentReviews } from '../services/public/reviewService.js';
import { ArrowRight, BadgeCheck, FileText, Sparkles, Truck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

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

export const Home = () => {
  const { categories, themeConfig } = useApp();
  const [shop, setShop] = useState(null);
  const [topRated, setTopRated] = useState([]);
  const [reviews, setReviews] = useState(null); // null until loaded
  const [failed, setFailed] = useState(false);
  const [currentSlide, setCurrentSlide] = useState(0);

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
      link: `/product/${p.id}`,
    })),
  ];
  const slide = slides[currentSlide] ?? slides[0];

  // Pictures and counts come from the products on sale in each category.
  const categoryTiles = (categories.categories || []).slice(0, 8).map((category) => ({
    ...category,
    ...(shop?.categories ?? []).find((c) => c.id === category.id),
  }));

  // Auto slide effect
  useEffect(() => {
    if (slides.length < 2) return undefined;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [slides.length]);

  return (
    <div className="flex flex-col gap-16 md:gap-24 overflow-hidden">
      
      {/* 1. Hero Image Slider */}
      <section className="relative h-[70vh] sm:h-[80vh] md:h-[85vh] bg-stone-900 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentSlide}
            initial={{ opacity: 0, scale: 1.05 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8 }}
            className="absolute inset-0"
          >
            {/* Slide Image overlay */}
            <div className="absolute inset-0 bg-gradient-to-r from-stone-950 via-stone-900/60 to-stone-950/20 z-10" />
            <img
              src={photo(slide.image, 1600)}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center opacity-85"
            />

            {/* Slide Content */}
            <div className="absolute inset-0 z-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col justify-center items-start mt-8">
              <motion.span
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="text-xs sm:text-sm font-semibold tracking-widest text-gold-400 uppercase mb-3.5 flex items-center gap-2"
              >
                {slide.tagline && <Sparkles className="w-4 h-4" />}
                {slide.tagline}
              </motion.span>
              
              <motion.h1
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                className="font-serif text-3xl sm:text-5xl md:text-6xl font-bold text-white tracking-wide max-w-3xl leading-tight mb-5 break-words line-clamp-3"
              >
                {slide.title}
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 }}
                className="text-stone-300 text-sm sm:text-base md:text-lg max-w-xl mb-9 leading-relaxed break-words line-clamp-3"
              >
                {slide.subtitle}
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 }}
              >
                <Link
                  to={slide.link}
                  className="px-8 py-3.5 bg-gold-500 hover:bg-gold-600 active:scale-95 text-stone-950 font-bold tracking-wider rounded-xl hover:shadow-lg transition-all flex items-center gap-2.5 cursor-pointer"
                >
                  {slide.buttonText}
                  <ArrowRight className="w-4.5 h-4.5" />
                </Link>
              </motion.div>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Slide Indicators */}
        <div className="absolute bottom-6 right-6 z-20 flex gap-2.5">
          {slides.length > 1 && slides.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Show slide ${i + 1}`}
              onClick={() => setCurrentSlide(i)}
              className={`w-3.5 h-3.5 rounded-full border-2 border-gold-400 bg-transparent cursor-pointer transition-all ${
                i === currentSlide ? 'bg-gold-500 w-8' : 'opacity-55'
              }`}
            />
          ))}
        </div>
      </section>

      {/* 2. Core Value Accents / Trust Badges */}
      <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 py-8 px-6 bg-white dark:bg-stone-900 border border-stone-100/50 dark:border-stone-800 rounded-2xl shadow-sm">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex items-start gap-4">
              <div className="p-3 bg-gold-100 dark:bg-stone-800 text-gold-700 rounded-xl">
                <Icon className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-serif font-semibold text-stone-950 dark:text-stone-100 mb-1">{title}</h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {failed && (
        <p role="alert" className="px-4 text-center text-sm text-red-600 dark:text-red-400">
          We couldn't load the products.{' '}
          <button type="button" onClick={load} className="underline font-semibold cursor-pointer">Try again</button>
        </p>
      )}

      {/* 3. Category Roundels Section */}
      {categoryTiles.length > 0 && (
      <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center space-y-3.5 mb-11">
          <span className="text-[11px] font-bold tracking-widest text-gold-600 dark:text-gold-400 uppercase">
            Categories
          </span>
          <h2 className="font-serif text-3.5xl md:text-4.5xl font-extrabold text-stone-900 dark:text-stone-100 tracking-tight">
            Shop by Category
          </h2>
          <div className="w-16 h-1 bg-gold-400 mx-auto rounded-full mt-2" />
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 animate-fade-in">
          {categoryTiles.map((cat) => (
            <Link
              to={`/shop?category=${cat.id}`}
              key={cat.id}
              className="group relative h-80 rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-shadow bg-gradient-to-br from-stone-600 to-stone-800 flex flex-col justify-end p-5"
            >
              <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-900/20 to-transparent z-10" />
              {cat.image && (
                <img
                  src={photo(cat.image, 800)}
                  alt=""
                  loading="lazy"
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                />
              )}
              <div className="relative z-20 space-y-1">
                <h3 className="font-sans text-base font-bold text-white tracking-wide capitalize">
                  {cat.name}
                </h3>
                {shop && (
                  <p className="text-xs text-amber-200 font-semibold leading-tight">
                    {cat.count ? `${cat.count} product${cat.count === 1 ? '' : 's'}` : 'Coming soon'}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      </section>
      )}

      {/* 4. Featured Collections */}
      {newest.length > 0 && (
      <section className="bg-stone-950 text-white py-20 border-y border-gold-500/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-start md:items-end justify-between mb-12 gap-4">
            <div className="space-y-3">
              <span className="text-[11px] font-bold tracking-widest text-gold-400 uppercase">
                Just added
              </span>
              <h2 className="font-serif text-3xl md:text-4xl font-bold tracking-wide">
                New Arrivals
              </h2>
            </div>
            <Link
              to="/shop"
              className="text-xs font-bold text-gold-400 hover:text-gold-200 transition-colors uppercase tracking-wider flex items-center gap-1"
            >
              See all products
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {newest.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </div>
      </section>
      )}

      {/* 5. Top rated */}
      {topRated.length > 0 && (
      <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center space-y-3.5 mb-11">
          <span className="text-[11px] font-bold tracking-widest text-gold-600 uppercase">
            Loved by customers
          </span>
          <h2 className="font-serif text-3xl md:text-4xl font-bold text-stone-900 dark:text-stone-100">
            Top Rated
          </h2>
          <div className="w-16 h-0.5 bg-maroon-500 mx-auto" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {topRated.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>
      )}

      {/* 6. Customer feedback */}
      {reviews && (
      <section className="bg-stone-100 dark:bg-stone-900/40 py-20 border-t border-stone-200 dark:border-stone-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center space-y-3.5 mb-11">
            <span className="text-[11px] font-bold tracking-widest text-gold-600 uppercase">
              Customer feedback
            </span>
            <h2 className="font-serif text-3xl md:text-4xl font-bold text-stone-900 dark:text-stone-100">
              What Customers Say
            </h2>
            {reviews.length > 0 && (
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto leading-relaxed">
                The latest reviews from customers who received their order.
              </p>
            )}
          </div>

          {reviews.length === 0 && (
            <div className="relative max-w-xl mx-auto p-8 sm:p-10 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl shadow-sm text-center space-y-4">
              <span aria-hidden="true" className="absolute top-4 right-6 text-6xl text-gold-500/20 font-serif font-bold pointer-events-none select-none">
                “
              </span>
              <p className="font-serif text-lg font-bold text-stone-900 dark:text-stone-100">
                Be the first to share your feedback
              </p>
              <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                Once your order is delivered, open the product and tell other shoppers what you think.
              </p>
              <Link
                to="/account?tab=orders"
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-gold-500 hover:bg-gold-600 text-stone-950 rounded-lg font-bold text-sm transition-colors"
              >
                Go to my orders
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}

          <div className="flex flex-wrap justify-center gap-8">
            {reviews.map((t) => (
              <div
                key={t.id}
                className="w-full md:w-[calc((100%-4rem)/3)] p-8 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl flex flex-col justify-between shadow-sm relative"
              >
                {/* quote mark */}
                <span className="absolute top-4 right-6 text-6xl text-gold-500/20 font-serif font-bold pointer-events-none select-none">
                  “
                </span>
                
                <p className=" text-stone-600 dark:text-stone-300 text-sm leading-relaxed mb-6 pr-8 italic whitespace-pre-line break-words line-clamp-6">
                  {t.comment}
                </p>

                <div className="flex items-center gap-4 border-t border-stone-200 dark:border-stone-800 pt-4 mt-auto">
                  <div aria-hidden="true" className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center bg-gold-100 dark:bg-stone-800 text-gold-700 dark:text-gold-300 font-bold">
                    {t.author.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h4 className="font-serif font-bold text-stone-900 dark:text-stone-100 text-sm">
                      {t.author}
                    </h4>
                    <Link to={`/product/${t.product.id}#reviews`} className="block text-xs text-gold-700 dark:text-gold-400 font-semibold mt-0.5 hover:underline">
                      {t.product.title}
                    </Link>
                    <Stars rating={t.rating} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
      )}

    </div>
  );
};
