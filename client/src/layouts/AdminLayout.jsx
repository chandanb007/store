import React, { Suspense, useEffect, useState } from 'react';
import * as dashboardService from '../services/admin/dashboardService.js';
import { getEnabled } from '../services/adminTestService.js';
import { Link, Navigate, useNavigate, useLocation, Outlet } from 'react-router-dom';
import { useApp } from '../contexts/AppContext.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { StoreLogo } from '../components/StoreLogo.jsx';
import { can, canOpen, isOwner, isTeam } from '../helpers/access.js';
import {
  LayoutDashboard,
  Box,
  ShoppingBag,
  Users,
  BarChart3,
  ArrowLeft,
  Menu,
  X,
  Palette,
  Tag,
  Star,
  TicketPercent,
  BellRing,
  UserCog,
  FileText,
  ReceiptIndianRupee,
  Undo2,
  Megaphone,
  FlaskConical,
  BrushCleaning,
  DatabaseBackup,
  SearchCheck,
  Sun,
  Moon, CreditCard } from 'lucide-react';

const GROUPS = ['Overview', 'Sales', 'Catalogue', 'Marketing', 'Settings', 'Developer'];

const NavLinks = ({ links, path }) => (
  <nav aria-label="Admin" className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-5 [scrollbar-width:thin] [scrollbar-color:var(--color-stone-600)_transparent]">
    {GROUPS.map((group) => {
      const inGroup = links.filter((link) => link.group === group);
      return inGroup.length > 0 && (
        <div key={group}>
          <p className="px-3 mb-1 text-xs font-medium text-stone-400">{group}</p>
          {inGroup.map(({ to, label, icon: Icon }) => {
            const active = path.startsWith(to);
            return (
              <Link
                key={to}
                to={to}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 min-h-10 px-3 rounded-lg text-sm transition-colors duration-200 ${active ? 'bg-gold-500 text-stone-950 font-semibold' : 'text-stone-200 hover:text-white hover:bg-stone-800'}`}
              >
                <Icon className={`w-4.5 h-4.5 shrink-0 ${active ? '' : 'text-stone-400'}`} />
                {label}
              </Link>
            );
          })}
        </div>
      );
    })}
  </nav>
);

export const AdminLayout = () => {
  const { currentUser, theme, toggleTheme, addNotification, themeConfig, refreshUser } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [goal, setGoal] = useState(null);
  const [devMode, setDevMode] = useState(false);

  // The API Tests and Clear Cache pages are only offered when the server has DEV_MODE on.
  useEffect(() => {
    if (!isOwner(currentUser)) return setDevMode(false);
    getEnabled().then((r) => setDevMode(r.data.data.enabled)).catch(() => setDevMode(false));
  }, [isOwner(currentUser)]);

  // Monthly goal for the sidebar: on page change, and when Stats Overview saves a new goal.
  useEffect(() => {
    if (!can(currentUser, "reports")) return setGoal(null);
    const loadGoal = () =>
      dashboardService.getGoal().then((r) => setGoal(r.data.data)).catch(() => setGoal(null));
    loadGoal();
    window.addEventListener("store:goal-updated", loadGoal);
    return () => window.removeEventListener("store:goal-updated", loadGoal);
  }, [location.pathname, can(currentUser, "reports")]);

  useEffect(() => setIsMobileOpen(false), [location.pathname]);

  // The owner can change what staff may open at any time: keep the menu right.
  useEffect(() => {
    if (currentUser?.role === "STAFF") refreshUser();
  }, [location.pathname]);

  // Auto-route locks
  React.useEffect(() => {
    if (!isTeam(currentUser)) {
      addNotification(
        "error",
        "Only the store's team can open the admin panel.",
      );
      navigate("/account");
    }
  }, [currentUser, navigate]);

  const allLinks = [
    { group: 'Overview', to: '/admin/dashboard', label: 'Stats Overview', icon: LayoutDashboard },
    { group: 'Catalogue', to: '/admin/products', label: 'Product Inventory', icon: Box },
    { group: 'Catalogue', to: '/admin/categories', label: 'Product Categories', icon: Tag },
    { group: 'Sales', to: '/admin/orders', label: 'Order Processing', icon: ShoppingBag },
    { group: 'Sales', to: '/admin/returns', label: 'Returns', icon: Undo2 },
    { group: 'Sales', to: '/admin/customers', label: 'Customer Logs', icon: Users },
    { group: 'Catalogue', to: '/admin/reviews', label: 'Product Reviews', icon: Star },
    { group: 'Marketing', to: '/admin/coupons', label: 'Coupons', icon: TicketPercent },
    { group: 'Marketing', to: '/admin/notifications', label: 'Notifications', icon: BellRing },
    { group: 'Marketing', to: '/admin/campaigns', label: 'Bulk Messages', icon: Megaphone },
    { group: 'Overview', to: '/admin/reports', label: 'Reports Hub', icon: BarChart3 },
    { group: 'Settings', to: '/admin/theme', label: 'Theme & Styling', icon: Palette },
    { group: 'Marketing', to: '/admin/seo', label: 'SEO', icon: SearchCheck },
    { group: 'Settings', to: '/admin/policies', label: 'Policy Pages', icon: FileText },
    { group: 'Settings', to: '/admin/payments', label: 'Payments', icon: CreditCard },
    { group: 'Settings', to: '/admin/business', label: 'Invoices & GST', icon: ReceiptIndianRupee },
    { group: 'Settings', to: '/admin/staff', label: 'Staff', icon: UserCog },
    { group: 'Settings', to: '/admin/backups', label: 'Backups', icon: DatabaseBackup },
    { group: 'Developer', to: '/admin/tests', label: 'API Tests', icon: FlaskConical, devOnly: true },
    { group: 'Developer', to: '/admin/cache', label: 'Clear Cache', icon: BrushCleaning, devOnly: true }
  ];
  const sidebarLinks = allLinks.filter((link) => canOpen(currentUser, link.to) && (!link.devOnly || devMode));
  // Nothing of the page is shown, and none of its data asked for, without access.
  if (!isTeam(currentUser)) return null;
  if (/^\/admin\/?$/.test(location.pathname) && sidebarLinks.length) return <Navigate to={sidebarLinks[0].to} replace />;
  const allowed = canOpen(currentUser, location.pathname);

  // Real figures; the goal is set on Stats Overview.
  const goalBox = goal && (
          <div className="px-3 pb-3">
            <Link to="/admin/dashboard" className="block rounded-xl bg-stone-800 p-4 hover:bg-stone-700 transition-colors duration-200">
              <p className="text-xs font-semibold text-white">Monthly goal</p>
              {goal.target ? (
                <>
                  <div className="mt-2 h-2 w-full rounded-full bg-white/10 overflow-hidden">
                    <div className="h-2 rounded-full bg-gold-500" style={{ width: `${Math.min(goal.progress ?? 0, 100)}%` }}></div>
                  </div>
                  <p className="mt-2 text-xs text-stone-300">
                    {goal.progress}% of ₹{goal.target.toLocaleString("en-IN")} reached · {goal.daysLeft} days left
                  </p>
                </>
              ) : (
                <p className="mt-2 text-xs text-stone-300">
                  ₹{goal.revenue.toLocaleString("en-IN")} sold this month. Set a goal on Stats Overview.
                </p>
              )}
            </Link>
          </div>
        );
  const current = allLinks.find((link) => location.pathname.startsWith(link.to));
  const brand = (
    <span className="flex items-center gap-2.5 min-w-0 text-gold-400">
      <StoreLogo className="w-8 h-8" />
      <span className="min-w-0">
        <span className="block truncate font-serif text-sm font-bold text-white capitalize">{themeConfig?.logoText || 'Store'}</span>
        <span className="block text-xs text-stone-400">Admin</span>
      </span>
    </span>
  );

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-stone-950 flex font-sans text-stone-800 dark:text-stone-100">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-lg focus:bg-stone-900 focus:text-white focus:text-sm focus:font-semibold">Skip to content</a>

      <aside className="hidden lg:flex flex-col w-60 shrink-0 sticky top-0 h-screen bg-stone-900 text-white border-r border-stone-800">
        <div className="h-16 px-6 flex items-center border-b border-stone-800">{brand}</div>
        <NavLinks links={sidebarLinks} path={location.pathname} />
        {goalBox}
      </aside>

      {isMobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex" onKeyDown={(e) => e.key === 'Escape' && setIsMobileOpen(false)}>
          <div className="absolute inset-0 bg-stone-950/60" onClick={() => setIsMobileOpen(false)} />
          <aside role="dialog" aria-modal="true" aria-label="Menu" className="relative flex flex-col w-72 max-w-[85vw] h-dvh bg-stone-900 text-white">
            <div className="h-16 pl-6 pr-3 flex items-center justify-between gap-3 border-b border-stone-800">
              {brand}
              <button type="button" autoFocus onClick={() => setIsMobileOpen(false)} aria-label="Close menu" className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg hover:bg-stone-800"><X className="w-5 h-5" /></button>
            </div>
            <NavLinks links={sidebarLinks} path={location.pathname} />
          </aside>
        </div>
      )}

      <div className="flex-grow flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 flex items-center gap-2 bg-white dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800">
          <button type="button" onClick={() => setIsMobileOpen(true)} aria-label="Open menu" className="btn-icon lg:hidden -ml-2.5"><Menu className="w-5 h-5" /></button>
          <p className="min-w-0 truncate text-sm font-semibold text-stone-800 dark:text-stone-100">{current?.label ?? 'Admin'}</p>
          <div className="ml-auto flex items-center gap-2 shrink-0">
            <button type="button" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} className="btn-icon">
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            <Link to="/" className="inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-lg border border-stone-300 dark:border-stone-700 text-sm font-semibold hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors duration-200 capitalize">
              <ArrowLeft className="w-4 h-4" /> View store
            </Link>
            <Link to="/account" aria-label={`Your account, ${currentUser.firstName}`} title="Your account" className="btn-icon -mr-2">
              <Avatar photo={currentUser.photo} />
            </Link>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="!outline-none flex-grow p-4 sm:p-6 lg:p-8 overflow-y-auto has-[[data-save-bar]]:overflow-visible">
          {allowed
            ? <Suspense fallback={<p role="status" className="text-sm text-stone-500">Loading…</p>}><Outlet /></Suspense>
            : (
              <div role="alert" className="max-w-md space-y-3 text-sm text-stone-700 dark:text-stone-300">
                <h1 className="font-serif text-xl font-bold text-stone-900 dark:text-white">You don't have access to this page</h1>
                <p>Ask the store's owner if you need it for your work.</p>
                {sidebarLinks.length > 0 && <Link to={sidebarLinks[0].to} className="inline-block font-semibold underline">Go to {sidebarLinks[0].label}</Link>}
              </div>
            )}
        </main>
      </div>

    </div>
  );
};
