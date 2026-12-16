import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider } from './contexts/AppContext.jsx';
import { ShopLayout } from './layouts/ShopLayout.jsx';
import { AdminLayout } from './layouts/AdminLayout.jsx';
import { Home } from './pages/Home.jsx';
import { ProductListing } from './pages/ProductListing.jsx';
import { ProductDetail } from './pages/ProductDetail.jsx';
import { Cart } from './pages/Cart.jsx';
import { Checkout } from './pages/Checkout.jsx';
import { WishlistPage } from './components/Wishlist.jsx';
import { UserAccount } from './pages/UserAccount.jsx';
import { AdminDashboard } from './pages/AdminDashboard.jsx';
import { AdminProducts } from './pages/AdminProducts.jsx';
import { AdminTheme } from './pages/AdminTheme.jsx';
import { AdminCategories } from './pages/admin/category/Categories.jsx';
import { NotificationToast } from './components/NotificationToast.jsx';
import Success from './pages/success.jsx'
import { TrackOrder } from './pages/TrackOrder.jsx';
import ScrollToTop from './scrollToTop.jsx';
import {OrderListing} from './pages/admin/order/OrderListing.jsx';
import { Customers } from './pages/admin/customer/Customers.jsx';
import { Reviews } from './pages/admin/review/Reviews.jsx';
import { Coupons } from './pages/admin/coupon/Coupons.jsx';
import { ReportsHub } from './pages/admin/reports/ReportsHub.jsx';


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
          </Route>

          {/* Administrative Registry */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="categories" element={<AdminCategories />} />
            <Route path="theme" element={<AdminTheme />} />
            <Route path="orders" element={<OrderListing />} />
            <Route path="customers" element={<Customers />} />
            <Route path="reviews" element={<Reviews />} />
            <Route path="coupons" element={<Coupons />} />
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
