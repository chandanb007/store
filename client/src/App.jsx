import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AppProvider } from './contexts/AppContext.jsx';
import { ShopLayout } from './layouts/ShopLayout.jsx';
import { Home } from './pages/Home.jsx';
import { ProductListing } from './pages/ProductListing.jsx';
import { ProductDetail } from './pages/ProductDetail.jsx';
import { Cart } from './pages/Cart.jsx';
import { Checkout } from './pages/Checkout.jsx';
import { WishlistPage } from './components/Wishlist.jsx';
import { UserAccount } from './pages/UserAccount.jsx';
import { NotificationToast } from './components/NotificationToast.jsx';
import Success from './pages/success.jsx'
import { TrackOrder } from './pages/TrackOrder.jsx';
import { ResetPassword } from './pages/ResetPassword.jsx';
import { Unsubscribe } from './pages/Unsubscribe.jsx';
import { PolicyPage } from './pages/PolicyPage.jsx';
import { Pay } from './pages/Pay.jsx';
import { NotFound } from './pages/NotFound.jsx';
import { PageHead } from './components/PageHead.jsx';
import ScrollToTop from './scrollToTop.jsx';
// Admin screens are downloaded only when an admin opens them, so shoppers'
// browsers never receive the admin code.
const AdminLayout = lazy(() => import('./layouts/AdminLayout.jsx').then((m) => ({ default: m.AdminLayout })));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard.jsx').then((m) => ({ default: m.AdminDashboard })));
const Products = lazy(() => import('./pages/admin/product/Products.jsx').then((m) => ({ default: m.Products })));
const ImportProducts = lazy(() => import('./pages/admin/product/import/ImportProducts.jsx').then((m) => ({ default: m.ImportProducts })));
const ProductForm = lazy(() => import('./pages/admin/product/ProductForm.jsx').then((m) => ({ default: m.ProductForm })));
const AdminTheme = lazy(() => import('./pages/AdminTheme.jsx').then((m) => ({ default: m.AdminTheme })));
const AdminCategories = lazy(() => import('./pages/admin/category/Categories.jsx').then((m) => ({ default: m.AdminCategories })));
const OrderListing = lazy(() => import('./pages/admin/order/OrderListing.jsx').then((m) => ({ default: m.OrderListing })));
const Customers = lazy(() => import('./pages/admin/customer/Customers.jsx').then((m) => ({ default: m.Customers })));
const Reviews = lazy(() => import('./pages/admin/review/Reviews.jsx').then((m) => ({ default: m.Reviews })));
const Coupons = lazy(() => import('./pages/admin/coupon/Coupons.jsx').then((m) => ({ default: m.Coupons })));
const Campaigns = lazy(() => import('./pages/admin/campaigns/Campaigns.jsx').then((m) => ({ default: m.Campaigns })));
const Policies = lazy(() => import('./pages/admin/policies/Policies.jsx').then((m) => ({ default: m.Policies })));
const Returns = lazy(() => import('./pages/admin/returns/Returns.jsx').then((m) => ({ default: m.Returns })));
const Payments = lazy(() => import('./pages/admin/payments/Payments.jsx').then((m) => ({ default: m.Payments })));
const Seo = lazy(() => import('./pages/admin/seo/Seo.jsx').then((m) => ({ default: m.Seo })));
const Backups = lazy(() => import('./pages/admin/backups/Backups.jsx').then((m) => ({ default: m.Backups })));
const ClearCache = lazy(() => import('./pages/admin/cache/ClearCache.jsx').then((m) => ({ default: m.ClearCache })));
const ApiTests = lazy(() => import('./pages/admin/tests/ApiTests.jsx').then((m) => ({ default: m.ApiTests })));
const Business = lazy(() => import('./pages/admin/business/Business.jsx').then((m) => ({ default: m.Business })));
const Staff = lazy(() => import('./pages/admin/staff/Staff.jsx').then((m) => ({ default: m.Staff })));
const Notifications = lazy(() => import('./pages/admin/notifications/Notifications.jsx').then((m) => ({ default: m.Notifications })));
const ReportsHub = lazy(() => import('./pages/admin/reports/ReportsHub.jsx').then((m) => ({ default: m.ReportsHub })));

const AdminLoading = () => (
  <div role="status" className="min-h-screen flex items-center justify-center text-sm text-stone-500 dark:text-stone-400">Loading…</div>
);

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
    <AppProvider>
      <BrowserRouter>
        <ScrollToTop />
        <PageHead />
        <Routes>
          {/* Shop Storefront */}
          <Route path="/" element={<ShopLayout />}>
            <Route index element={<Home />} />
            <Route path="shop" element={<ProductListing />} />
            <Route path="category/:slug" element={<ProductListing />} />
            <Route path="product/:id" element={<ProductDetail />} />
            <Route path="cart" element={<Cart />} />
            <Route path="checkout" element={<Checkout />} />
            <Route path="wishlist" element={<WishlistPage />} />
            <Route path="account" element={<UserAccount />} />
            <Route path="/success/:orderNumber" element={<Success />} />
            <Route path="tracking/:orderNumber" element={<TrackOrder />} />
            <Route path="reset-password" element={<ResetPassword />} />
            <Route path="policies/:key" element={<PolicyPage />} />
            <Route path="pay/:orderNumber" element={<Pay />} />
            <Route path="unsubscribe" element={<Unsubscribe />} />
            <Route path="*" element={<NotFound />} />
          </Route>

          {/* Administrative Registry */}
          <Route path="/admin" element={<Suspense fallback={<AdminLoading />}><AdminLayout /></Suspense>}>
            {/* /admin itself: AdminLayout opens the first page the user has access to. */}
            <Route index element={null} />
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="products" element={<Products />} />
            <Route path="products/new" element={<ProductForm />} />
            <Route path="products/import" element={<ImportProducts />} />
            <Route path="products/:id" element={<ProductForm />} />
            <Route path="categories" element={<AdminCategories />} />
            <Route path="theme" element={<AdminTheme />} />
            <Route path="orders" element={<OrderListing />} />
            <Route path="customers" element={<Customers />} />
            <Route path="reviews" element={<Reviews />} />
            <Route path="coupons" element={<Coupons />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="policies" element={<Policies />} />
            <Route path="returns" element={<Returns />} />
            <Route path="business" element={<Business />} />
            <Route path="payments" element={<Payments />} />
            <Route path="tests" element={<ApiTests />} />
            <Route path="seo" element={<Seo />} />
            <Route path="backups" element={<Backups />} />
            <Route path="cache" element={<ClearCache />} />
            <Route path="staff" element={<Staff />} />
            <Route path="campaigns" element={<Campaigns />} />
            <Route path="reports" element={<ReportsHub />} />
          </Route>

        </Routes>
        <NotificationToast />
      </BrowserRouter>
    </AppProvider>
    </MotionConfig>
  );
}
