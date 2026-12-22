import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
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
const Notifications = lazy(() => import('./pages/admin/notifications/Notifications.jsx').then((m) => ({ default: m.Notifications })));
const ReportsHub = lazy(() => import('./pages/admin/reports/ReportsHub.jsx').then((m) => ({ default: m.ReportsHub })));

const AdminLoading = () => (
  <div role="status" className="min-h-screen flex items-center justify-center text-sm text-stone-500">Loading…</div>
);

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          {/* Shop Storefront */}
          <Route path="/" element={<ShopLayout />}>
            <Route index element={<Home />} />
            <Route path="shop" element={<ProductListing />} />
            <Route path="product/:id" element={<ProductDetail />} />
            <Route path="cart" element={<Cart />} />
            <Route path="checkout" element={<Checkout />} />
            <Route path="wishlist" element={<WishlistPage />} />
            <Route path="account" element={<UserAccount />} />
            <Route path="/success/:orderNumber" element={<Success />} />
            <Route path="tracking/:orderNumber" element={<TrackOrder />} />
            <Route path="reset-password" element={<ResetPassword />} />
            <Route path="unsubscribe" element={<Unsubscribe />} />
          </Route>

          {/* Administrative Registry */}
          <Route path="/admin" element={<Suspense fallback={<AdminLoading />}><AdminLayout /></Suspense>}>
            <Route index element={<Navigate to="dashboard" replace />} />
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
            <Route path="campaigns" element={<Campaigns />} />
            <Route path="reports" element={<ReportsHub />} />
          </Route>

          {/* Catch-all Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <NotificationToast />
      </BrowserRouter>
    </AppProvider>
  );
}
