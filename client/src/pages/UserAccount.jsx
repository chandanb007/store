import React, { useEffect, useState } from 'react';
import { ChangePassword } from "../components/ChangePassword.jsx";
import { MarketingPreferences } from "../components/MarketingPreferences.jsx";
import { forgotPassword } from "../services/authService.js";
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useApp } from '../contexts/AppContext.jsx';
import { AddressBook } from '../components/AddressBook.jsx';
import { Wishlist } from '../components/Wishlist.jsx';
import { OrderHistory } from '../components/OrderHistory.jsx';
import {
  User,
  Mail,
  BookOpen,
  Heart,
  History,
  UserCheck,
} from "lucide-react";

export const UserAccount = () => {
  const {
    currentUser,
    login,
    register,
    logout,
    updateProfile,
    addNotification,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Active Tab state for Authenticated User
  // It lives in the URL, so links to /account?tab=orders always work.
  const activeTab = ["profile", "addresses", "orders", "wishlist"].includes(searchParams.get("tab"))
    ? searchParams.get("tab")
    : "profile";

  // Authentication mode ('login' | 'register' | 'forgot')
  const [authMode, setAuthMode] = useState("login");

  // Input states
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signup, setSignup] = useState({ firstName: "", lastName: "", mobile: "" });
  const [authBusy, setAuthBusy] = useState(false);

  // Profile Edit fields
  const [profile, setProfile] = useState({
    firstName: currentUser?.firstName || "",
    lastName: currentUser?.lastName || "",
    mobile: currentUser?.mobile || "",
  });
  const [savingProfile, setSavingProfile] = useState(false);
  // Fill the form once the server's copy of the user arrives.
  useEffect(() => {
    setProfile({
      firstName: currentUser?.firstName || "",
      lastName: currentUser?.lastName || "",
      mobile: currentUser?.mobile || "",
    });
  }, [currentUser?.id, currentUser?.firstName, currentUser?.lastName, currentUser?.mobile]);

  // Back to where the shopper was going, e.g. /account?next=/checkout.
  // Only same-site paths, never "//other-site".
  const goToNext = () => {
    const next = searchParams.get("next");
    if (next && next.startsWith("/") && !next.startsWith("//")) navigate(next, { replace: true });
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    const res = await login(email, password);
    setAuthBusy(false);
    if (res.success) {
      setPassword("");
      // Back to where the shopper was going, e.g. /account?next=/checkout.
      // Only same-site paths, never "//other-site".
      const next = searchParams.get("next");
      if (next && next.startsWith("/") && !next.startsWith("//")) navigate(next, { replace: true });
    } else {
      addNotification("error", res.error || "Authentication error.");
    }
  };

  // Asks for a reset email. The reply is the same whether or not the email has an account.
  const [resetSentTo, setResetSentTo] = useState("");
  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    try {
      await forgotPassword(email.trim());
      setResetSentTo(email.trim());
    } catch (error) {
      addNotification("error", error.response?.data?.message || "We couldn't send the email. Please try again.");
    }
    setAuthBusy(false);
  };

  // Creates the account on the server and signs in.
  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (authBusy) return;
    if (password.length < 8) {
      addNotification("error", "Use at least 8 characters for your password.");
      return;
    }
    setAuthBusy(true);
    const res = await register({ ...signup, email, password });
    setAuthBusy(false);
    if (res.success) {
      setPassword("");
      goToNext();
    } else {
      addNotification("error", res.error || "We couldn't create your account.");
    }
  };

  const handleProfileUpdate = async (e) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    await updateProfile({
      firstName: profile.firstName.trim(),
      lastName: profile.lastName.trim(),
      mobile: profile.mobile.trim(),
    });
    setSavingProfile(false);
  };

  // If user is NOT authenticated, display Login / Register pages
  if (!currentUser) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        {/* Toggle selectors */}
        <div className="flex bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-1 mb-8">
          <button
            onClick={() => setAuthMode("login")}
            className={`flex-1 py-2 text-xs font-bold uppercase cursor-pointer rounded-lg transition-all ${
              authMode === "login"
                ? "bg-gold-500 text-stone-950 font-extrabold shadow-sm"
                : "text-stone-500 dark:text-stone-400"
            }`}
          >
            Sign in
          </button>
          <button
            onClick={() => setAuthMode("register")}
            className={`flex-1 py-2 text-xs font-bold uppercase cursor-pointer rounded-lg transition-all ${
              authMode === "register"
                ? " bg-gold-500 text-stone-950 font-extrabold shadow-sm"
                : "text-stone-500 dark:text-stone-400"
            }`}
          >
            Register
          </button>
        </div>

        {/* 1. Login Card */}
        {authMode === "login" && (
          <div className="bg-white dark:bg-stone-900 border border-stone-100/45 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-xl space-y-6">
            <div className="text-center space-y-1.5">
              <span className="font-serif text-2xl font-bold dark:text-white">
                Sign in
              </span>
              <p className="text-stone-400 text-[11px] leading-relaxed">
                Enter your credentials to manage custom collections and order
                history.
              </p>
            </div>

            <form
              onSubmit={handleLoginSubmit}
              className="space-y-4 text-xs font-semibold text-stone-400"
            >
              <div className="space-y-1.5">
                <label>Email ID *</label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-3 pl-10 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none"
                  />
                  <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-stone-400" />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label>Password *</label>
                  <button
                    type="button"
                    onClick={() => setAuthMode("forgot")}
                    className="text-[10px] font-bold text-maroon-500 dark:text-gold-400 hover:underline hover:text-gold-600"
                  >
                    Forgot Password?
                  </button>
                </div>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-3.5 disabled:opacity-60 bg-gold-500 hover:bg-gold-600 text-stone-950 font-bold uppercase rounded-xl tracking-wider cursor-pointer shadow-md transition-shadow"
              >
                {authBusy ? "Signing in…" : "Sign in"}
              </button>
            </form>

          </div>
        )}

        {/* 2. Register Card */}
        {authMode === "register" && (
          <div className="bg-white dark:bg-stone-900 border border-stone-100/45 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-xl space-y-6">
            <div className="text-center space-y-1.5">
              <span className="font-serif text-2xl font-bold dark:text-white">
                Create your account
              </span>
              <p className="text-stone-400 text-[11px] leading-relaxed">
                Save your addresses and wishlist, and follow your orders.
              </p>
            </div>

            <form
              onSubmit={handleRegisterSubmit}
              className="space-y-4 text-xs font-semibold text-stone-400"
            >
              <div className="space-y-1.5">
                <label>First name *</label>
                <input
                  type="text" required
                  value={signup.firstName}
                  onChange={(e) => setSignup({ ...signup, firstName: e.target.value })}
                  className="w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label>Last name</label>
                <input
                  type="text"
                  value={signup.lastName}
                  onChange={(e) => setSignup({ ...signup, lastName: e.target.value })}
                  className="w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label>Email ID *</label>
                <input
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label>Mobile number (optional)</label>
                <input
                  type="tel"
                  value={signup.mobile}
                  onChange={(e) => setSignup({ ...signup, mobile: e.target.value })}
                  className="w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label>Password * (at least 8 characters)</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 hover:bg-gold-500 bg-gold-500 text-stone-950 font-bold uppercase rounded-xl tracking-wider cursor-pointer shadow-md transition-shadow"
              >
                {authBusy ? "Creating account…" : "Create account"}
              </button>
            </form>
          </div>
        )}

        {/* 3. Forgot Password Card */}
        {authMode === "forgot" && (
          <div className="bg-white dark:bg-stone-900 border border-stone-100/45 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-xl space-y-6">
            <div className="text-center space-y-1.5">
              <span className="font-serif text-2xl font-bold dark:text-white">
                Forgot your password?
              </span>
            </div>

            {resetSentTo ? (
              <div role="status" className="space-y-4 text-center">
                <div className="mx-auto w-12 h-12 rounded-full bg-gold-500/15 flex items-center justify-center">
                  <Mail className="w-5 h-5 text-gold-600" />
                </div>
                <p className="text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
                  If an account uses <strong className="break-all">{resetSentTo}</strong>, we've sent it an email with a link to choose a new password.
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                  The link works for 30 minutes. Not there after a few minutes? Check your spam folder, or try again.
                </p>
                <div className="flex flex-col gap-2 text-xs font-semibold">
                  <button type="button" className="underline cursor-pointer text-stone-600 dark:text-stone-300" onClick={() => setResetSentTo("")}>
                    Use a different email
                  </button>
                  <button type="button" className="underline cursor-pointer text-stone-600 dark:text-stone-300" onClick={() => { setResetSentTo(""); setAuthMode("login"); }}>
                    Back to sign in
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleForgotSubmit} className="space-y-4 text-xs font-semibold text-stone-400">
                <p className="text-xs font-normal text-stone-500 dark:text-stone-400 text-center leading-relaxed">
                  Enter the email you shop with and we'll send you a link to choose a new password.
                </p>
                <div className="space-y-1.5">
                  <label htmlFor="forgot-email">Email ID *</label>
                  <div className="relative">
                    <input
                      id="forgot-email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-3 pl-10 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none"
                    />
                    <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-stone-400" />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3.5 disabled:opacity-60 bg-gold-500 hover:bg-gold-600 text-stone-950 font-bold uppercase rounded-xl tracking-wider cursor-pointer shadow-md"
                >
                  {authBusy ? "Sending…" : "Email me a reset link"}
                </button>
                <button type="button" className="w-full underline font-semibold text-stone-500 cursor-pointer" onClick={() => setAuthMode("login")}>
                  Back to sign in
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    );
  }

  // If user IS authenticated, display standard Account Dashboard
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Welcoming Header info */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-stone-100 dark:border-stone-900 pb-6 mb-10 h-fit">
        <div>
          <span className="text-[10px] font-bold text-gold-600 uppercase tracking-widest flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5" />
            My account
          </span>
          <h1 className="font-serif text-3xl font-bold text-stone-900 dark:text-white mt-1">
            Welcome, {currentUser.firstName}
          </h1>
        </div>

        <div className="flex gap-2 w-full sm:w-auto">
          {currentUser.role === "ADMIN" && (
            <Link
              to="/admin/dashboard"
              className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-stone-950 text-xs font-bold uppercase rounded-lg shadow-sm"
            >
              Admin panel
            </Link>
          )}

          <button
            onClick={logout}
            className="px-4 py-2 border border-stone-200 hover:bg-stone-100 text-stone-600 dark:text-stone-300 dark:border-stone-800 dark:hover:bg-stone-950 text-xs font-bold uppercase rounded-lg cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Navigation Tabs */}
        <div className="lg:col-span-1 space-y-1.5 bg-white dark:bg-stone-900 p-5 rounded-2xl border border-stone-100/45 dark:border-stone-800 h-fit">
          {[
            { id: "profile", label: "Profile", icon: User },
            { id: "addresses", label: "Address Book", icon: BookOpen },
            { id: "orders", label: "Order History", icon: History },
            { id: "wishlist", label: "My Wishlist", icon: Heart },
          ].map((tab) => {
            const IconComponent = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setSearchParams({ tab: tab.id });
                }}
                className={`w-full px-3.5 py-3 text-xs font-bold rounded-xl flex items-center gap-2.5 transition-all text-left cursor-pointer uppercase tracking-wider ${
                  activeTab === tab.id
                    ? " bg-gold-500 text-stone-950"
                    : "text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-950"
                }`}
              >
                <IconComponent className="w-4.5 h-4.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Body Contents */}
        <div className="lg:col-span-3">
          {/* A. PROFILE EDITOR */}
          {activeTab === "profile" && (
            <div className="bg-white dark:bg-stone-900 border border-stone-100/45 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-sm space-y-6">
              <h2 className="font-serif text-lg font-bold pb-2 border-b border-stone-100 dark:border-stone-800 dark:text-white">
                Profile details
              </h2>

              <form
                onSubmit={handleProfileUpdate}
                className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs font-semibold text-stone-400"
              >
                <div className="space-y-1.5">
                  <label>First name *</label>
                  <input
                    type="text" required
                    value={profile.firstName}
                    onChange={(e) => setProfile({ ...profile, firstName: e.target.value })}
                    className="w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label>Last name</label>
                  <input
                    type="text"
                    value={profile.lastName}
                    onChange={(e) => setProfile({ ...profile, lastName: e.target.value })}
                    className="w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label>Mobile number</label>
                  <input
                    type="tel"
                    value={profile.mobile}
                    onChange={(e) => setProfile({ ...profile, mobile: e.target.value })}
                    className="w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label>Email Address</label>
                  <input
                    type="email"
                    disabled
                    value={currentUser.email}
                    className="w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-100 dark:bg-stone-950 text-stone-400 font-semibold focus:outline-none cursor-not-allowed"
                  />
                  <span className="text-[10px] text-stone-400 font-medium">
                    Contact us to change your email.
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label>Account type</label>
                  <input
                    type="text"
                    disabled
                    value={currentUser.role}
                    className="w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-100 dark:bg-stone-950 text-stone-400 font-semibold focus:outline-none capitalize cursor-not-allowed"
                  />
                </div>

                <button
                  type="submit"
                  className="px-5 py-3 bg-gold-400 hover:bg-gold-500 active:scale-95 text-stone-950 font-bold rounded-xl text-xs uppercase tracking-wider h-fit sm:col-span-2 self-end shadow-sm cursor-pointer"
                >
                  {savingProfile ? "Saving…" : "Save Profile Modifications"}
                </button>
              </form>
            </div>
          )}

          {activeTab === "profile" && <div className="mt-6 space-y-6"><ChangePassword /><MarketingPreferences /></div>}

          {/* B. ADDRESS BOOK */}
          {activeTab === "addresses" && <AddressBook />}

          {/* C. ORDER HISTORY */}
          {activeTab === "orders" && <OrderHistory />}

          {/* D. WISHLIST */}
          {activeTab === "wishlist" && <Wishlist />}
        </div>
      </div>
    </div>
  );
};
