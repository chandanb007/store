import { isTeam } from "../helpers/access.js";
import { usePolicies } from "../helpers/usePolicies.js";
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, Outlet, useLocation } from 'react-router-dom';
import { useApp } from '../contexts/AppContext.jsx';
import { ShoppingBag, Heart, User, Menu, X, Search, LogOut, LayoutDashboard, Moon, Sun } from 'lucide-react';
import { Avatar } from "../components/Avatar.jsx";
import { StoreLogo } from '../components/StoreLogo.jsx';

const CountBadge = ({ count }) =>
  count > 0 && (
    <span className="absolute top-0.5 right-0 min-w-4.5 h-4.5 px-1 rounded-full bg-stone-900 dark:bg-gold-400 text-white dark:text-stone-950 text-[11px] font-bold leading-none tabular-nums flex items-center justify-center">
      {count > 99 ? '99+' : count}
    </span>
  );

const FooterLinks = ({ title, links }) => (
  <nav aria-label={title}>
    <h2 className="text-sm font-semibold text-white mb-3">{title}</h2>
    <ul className="text-sm">
      {links.map(([to, label]) => (
        <li key={to}><Link to={to} className="inline-block py-1.5 text-stone-300 hover:text-white hover:underline underline-offset-4">{label}</Link></li>
      ))}
    </ul>
  </nav>
);

export const ShopLayout = () => {
  const { cart,gustCart, wishlist, currentUser, logout, theme, toggleTheme, themeConfig, categories } = useApp();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const { pages: policyPages } = usePolicies();
  const navigate = useNavigate();
  const location = useLocation();

  // The menu closes whenever another page opens.
  useEffect(() => setIsMobileMenuOpen(false), [location.pathname, location.search]);

  const activeCategories = categories.categories ?? [];

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/shop?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };
  const cartCount = currentUser ? cart[0]?.items.reduce((sum, item) => sum + item.qty, 0): gustCart.reduce((sum, item) => sum + item.quantity, 0);
  const wishlistCount = wishlist?.length ?? 0;
  const menu = [['/shop', 'Shop all'], ...activeCategories.map((cat) => [`/category/${encodeURIComponent(cat.slug)}`, cat.name])];

  const searchBox = (
    <form role="search" onSubmit={handleSearchSubmit} className="relative w-full">
      <Search aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
      <input
        type="search"
        aria-label="Search products"
        placeholder="Search products"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        className="w-full h-11 pl-10 pr-4 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:placeholder:text-stone-400"
      />
    </form>
  );

  return (
    <div className="store-theme min-h-screen flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-lg focus:bg-stone-900 focus:text-white focus:text-sm focus:font-semibold">
        Skip to content
      </a>

      {/* Announcement (Theme & Styling) */}
      {themeConfig?.announcementEnabled && themeConfig?.announcement && (
        <p className="bg-stone-900 text-stone-100 text-xs sm:text-sm font-medium text-center py-2 px-4">{themeConfig.announcement}</p>
      )}

      <header className="sticky top-0 z-30 bg-white/95 dark:bg-stone-950/95 backdrop-blur-md border-b border-stone-200 dark:border-stone-800">
        <div className="page h-16 flex items-center gap-2 sm:gap-4 lg:gap-6">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-expanded={isMobileMenuOpen}
            aria-controls="shop-menu"
            aria-label={isMobileMenuOpen ? 'Close menu' : 'Open menu'}
            className="btn-icon lg:hidden -ml-2.5 shrink-0"
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <Link to="/" className="flex items-center gap-2.5 min-w-0 text-gold-700 dark:text-gold-400">
            <StoreLogo className="hidden min-[400px]:block w-8 h-8" />
            <span className="min-w-0">
              <span className="block truncate font-serif text-lg font-bold leading-tight text-stone-900 dark:text-stone-100 capitalize">{themeConfig?.logoText || 'Store'}</span>
              {themeConfig?.logoSubtext && <span className="hidden sm:block truncate text-xs leading-tight text-stone-600 dark:text-stone-400">{themeConfig.logoSubtext}</span>}
            </span>
          </Link>

          <nav aria-label="Main" className="hidden lg:flex items-center gap-1 shrink-0">
            {menu.slice(0, 4).map(([to, label]) => {
              const active = location.pathname === to;
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  className={`px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors duration-200 ${active ? 'text-stone-950 dark:text-white bg-stone-100 dark:bg-stone-800' : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'}`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden md:block flex-1 max-w-sm ml-auto">{searchBox}</div>

          <div className="flex items-center shrink-0 ml-auto md:ml-0 -mr-2.5">
            <button type="button" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} className="btn-icon hidden sm:inline-flex">
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            {isTeam(currentUser) && (
              <Link to="/admin" aria-label="Admin panel" title="Admin panel" className="btn-icon hidden sm:inline-flex"><LayoutDashboard className="w-5 h-5" /></Link>
            )}
            <Link to="/account" aria-label={currentUser ? `Your account, ${currentUser.firstName}` : 'Sign in'} title={currentUser ? 'Your account' : 'Sign in'} className="btn-icon">
              {currentUser
                ? <Avatar photo={currentUser.photo} className="w-8 h-8" />
                : <User className="w-5 h-5" />}
            </Link>
            <Link to="/wishlist" aria-label={`Wishlist, ${wishlistCount} saved`} title="Wishlist" className="btn-icon"><Heart className="w-5 h-5" /><CountBadge count={wishlistCount} /></Link>
            <Link to="/cart" aria-label={`Cart, ${cartCount || 0} items`} title="Cart" className="btn-icon"><ShoppingBag className="w-5 h-5" /><CountBadge count={cartCount} /></Link>
          </div>
        </div>

        {isMobileMenuOpen && (
          <div id="shop-menu" className="lg:hidden border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-950 max-h-[calc(100dvh-4rem)] overflow-y-auto">
            <div className="page py-4 space-y-3">
              <div className="md:hidden">{searchBox}</div>
              <nav aria-label="Menu" className="grid sm:grid-cols-2">
                {menu.map(([to, label]) => (
                  <Link key={to} to={to} className="px-3 py-3 rounded-lg text-sm font-medium text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800">{label}</Link>
                ))}
              </nav>
              <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex flex-wrap gap-2 sm:hidden">
                <button type="button" onClick={toggleTheme} className="btn-outline">
                  {theme === 'dark' ? <><Sun className="w-4 h-4" /> Light theme</> : <><Moon className="w-4 h-4" /> Dark theme</>}
                </button>
                {isTeam(currentUser) && <Link to="/admin" className="btn-outline"><LayoutDashboard className="w-4 h-4" /> Admin panel</Link>}
                {currentUser && <button type="button" onClick={logout} className="btn-outline"><LogOut className="w-4 h-4" /> Sign out</button>}
              </div>
            </div>
          </div>
        )}
      </header>

      <main id="main" tabIndex={-1} className="flex-grow !outline-none">
        <Outlet />
      </main>

      <footer className="mt-16 bg-stone-950 text-stone-300">
        <div className="page py-12 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-10">
          <div className="col-span-2 lg:col-span-1 space-y-3">
            <div className="flex items-center gap-2.5 text-gold-400">
              <StoreLogo className="w-8 h-8" />
              <span className="font-serif text-lg font-bold text-white capitalize">{themeConfig?.logoText || 'Store'}</span>
            </div>
            {themeConfig?.tagline && <p className="text-sm leading-relaxed max-w-xs">{themeConfig.tagline}</p>}
          </div>
          <FooterLinks title="Categories" links={menu.slice(1, 6)} />
          <FooterLinks title="Your account" links={[['/account?tab=orders', 'Orders and tracking'], ['/wishlist', 'Wishlist'], ['/cart', 'Cart'], ['/account', 'Profile']]} />
          {/* Policy pages the owner has published */}
          {policyPages.length > 0 && <FooterLinks title="Help and policies" links={policyPages.map(({ key, title }) => [`/policies/${key}`, title])} />}
        </div>
        <div className="border-t border-stone-800">
          <p className="page py-5 text-xs text-stone-400">© {new Date().getFullYear()} {themeConfig?.logoText}</p>
        </div>
      </footer>
    </div>
  );
};
