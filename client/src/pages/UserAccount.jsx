import { Avatar } from "../components/Avatar.jsx";
import { PhotoButtons } from "../components/PhotoButtons.jsx";
import { PolicyLinks } from "../components/PolicyLinks.jsx";
import { isTeam } from "../helpers/access.js";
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
} from "lucide-react";

export const UserAccount = () => {
  const {
    currentUser,
    login,
    register,
    logout,
    updateProfile,
    changeMyPhoto,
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
            className={`flex-1 min-h-11 text-sm font-semibold rounded-lg transition-colors duration-200 ${
              authMode === "login"
                ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"
                : "text-stone-500 dark:text-stone-400"
            }`}
          >
            Sign in
          </button>
          <button
            onClick={() => setAuthMode("register")}
            className={`flex-1 min-h-11 text-sm font-semibold rounded-lg transition-colors duration-200 ${
              authMode === "register"
                ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"
                : "text-stone-500 dark:text-stone-400"
            }`}
          >
            Register
          </button>
        </div>

        {/* 1. Login Card */}
        {authMode === "login" && (
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-sm space-y-6">
            <div className="text-center space-y-1.5">
              <h1 className="section-title">
                Sign in
              </h1>
              <p className="text-stone-500 dark:text-stone-400 text-xs leading-relaxed">
                See your orders, wishlist and saved addresses.
              </p>
            </div>

            <form
              onSubmit={handleLoginSubmit}
              className="space-y-4 text-sm font-medium text-stone-700 dark:text-stone-300"
            >
              <div className="space-y-1.5">
                <label htmlFor="account-email-id">Email *</label>
                <div className="relative">
                  <input id="account-email-id"
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="field pl-10"
                  />
                  <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-stone-500 dark:text-stone-400" />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label htmlFor="account-password">Password *</label>
                  <button
                    type="button"
                    onClick={() => setAuthMode("forgot")}
                    className="text-xs font-bold text-gold-700 dark:text-gold-400 hover:underline hover:text-gold-700"
                  >
                    Forgot Password?
                  </button>
                </div>
                <input id="account-password"
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="field"
                />
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="btn-primary w-full"
              >
                {authBusy ? "Signing in…" : "Sign in"}
              </button>
            </form>

          </div>
        )}

        {/* 2. Register Card */}
        {authMode === "register" && (
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-sm space-y-6">
            <div className="text-center space-y-1.5">
              <h1 className="section-title">
                Create your account
              </h1>
              <p className="text-stone-500 dark:text-stone-400 text-xs leading-relaxed">
                Save your addresses and wishlist, and follow your orders.
              </p>
            </div>

            <form
              onSubmit={handleRegisterSubmit}
              className="space-y-4 text-sm font-medium text-stone-700 dark:text-stone-300"
            >
              <div className="space-y-1.5">
                <label htmlFor="account-first-name">First name *</label>
                <input id="account-first-name"
                  type="text" required
                  value={signup.firstName}
                  onChange={(e) => setSignup({ ...signup, firstName: e.target.value })}
                  className="field"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="account-last-name">Last name</label>
                <input id="account-last-name"
                  type="text"
                  value={signup.lastName}
                  onChange={(e) => setSignup({ ...signup, lastName: e.target.value })}
                  className="field"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="account-email-id">Email *</label>
                <input id="account-email-id"
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="field"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="account-mobile-number-optional">Mobile number (optional)</label>
                <input id="account-mobile-number-optional"
                  type="tel"
                  value={signup.mobile}
                  onChange={(e) => setSignup({ ...signup, mobile: e.target.value })}
                  className="field"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="account-password-at-least-characters">Password * (at least 8 characters)</label>
                <input id="account-password-at-least-characters"
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="field"
                />
              </div>

              <button
                type="submit"
                className="btn-primary w-full"
              >
                {authBusy ? "Creating account…" : "Create account"}
              </button>
              <PolicyLinks before="By creating an account you agree to our" keys={["terms", "privacy"]} className="text-center text-xs text-stone-500 dark:text-stone-400" />
            </form>
          </div>
        )}

        {/* 3. Forgot Password Card */}
        {authMode === "forgot" && (
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-sm space-y-6">
            <div className="text-center space-y-1.5">
              <h1 className="section-title">
                Forgot your password?
              </h1>
            </div>

            {resetSentTo ? (
              <div role="status" className="space-y-4 text-center">
                <div className="mx-auto w-12 h-12 rounded-full bg-gold-500/15 flex items-center justify-center">
                  <Mail className="w-5 h-5 text-gold-700 dark:text-gold-400" />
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
              <form onSubmit={handleForgotSubmit} className="space-y-4 text-sm font-medium text-stone-700 dark:text-stone-300">
                <p className="text-xs font-normal text-stone-500 dark:text-stone-400 text-center leading-relaxed">
                  Enter the email you shop with and we'll send you a link to choose a new password.
                </p>
                <div className="space-y-1.5">
                  <label htmlFor="forgot-email">Email *</label>
                  <div className="relative">
                    <input
                      id="forgot-email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="field pl-10"
                    />
                    <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-stone-500 dark:text-stone-400" />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="btn-primary w-full"
                >
                  {authBusy ? "Sending…" : "Email me a reset link"}
                </button>
                <button type="button" className="w-full underline font-semibold text-stone-500 dark:text-stone-400 cursor-pointer" onClick={() => setAuthMode("login")}>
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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Welcoming Header info */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-4 min-w-0">
          <Avatar photo={currentUser.photo} className="w-14 h-14" />
          <div className="min-w-0">
            <h1 className="page-title">Hello, {currentUser.firstName}</h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400 break-all">{currentUser.email}</p>
          </div>
        </div>

        <div className="flex gap-2 w-full sm:w-auto">
          {isTeam(currentUser) && (
            <Link
              to="/admin"
              className="btn-outline"
            >
              Admin panel
            </Link>
          )}

          <button
            onClick={logout}
            className="btn-outline"
          >
            Sign out
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Navigation Tabs */}
        <div className="lg:col-span-1 flex lg:flex-col gap-1 overflow-x-auto card p-2 h-fit">
          {[
            { id: "profile", label: "Profile", icon: User },
            { id: "addresses", label: "Addresses", icon: BookOpen },
            { id: "orders", label: "Orders", icon: History },
            { id: "wishlist", label: "Wishlist", icon: Heart },
          ].map((tab) => {
            const IconComponent = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={activeTab === tab.id ? "page" : undefined}
                onClick={() => {
                  setSearchParams({ tab: tab.id });
                }}
                className={`shrink-0 lg:w-full px-3.5 py-3 text-sm font-medium rounded-xl flex items-center gap-2.5 whitespace-nowrap text-left transition-colors duration-200 ${
                  activeTab === tab.id
                    ? "bg-stone-100 dark:bg-stone-800 text-stone-950 dark:text-white font-semibold"
                    : "text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800/60"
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
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-sm space-y-6">
              <h2 className="font-serif text-lg font-bold pb-2 border-b border-stone-100 dark:border-stone-800 dark:text-white">
                Profile details
              </h2>

              <section aria-label="Profile photo" className="flex flex-col sm:flex-row sm:items-center gap-4">
                <Avatar photo={currentUser.photo} className="w-24 h-24" />
                <div className="space-y-2">
                  <PhotoButtons hasPhoto={Boolean(currentUser.photo)} onUpload={changeMyPhoto} onRemove={() => changeMyPhoto(null)} />
                  <p className="text-xs text-stone-600 dark:text-stone-400">Shown in your account, to our team, and next to reviews you write.</p>
                </div>
              </section>

              <form
                onSubmit={handleProfileUpdate}
                className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm font-medium text-stone-700 dark:text-stone-300"
              >
                <div className="space-y-1.5">
                  <label htmlFor="account-first-name">First name *</label>
                  <input id="account-first-name"
                    type="text" required
                    value={profile.firstName}
                    onChange={(e) => setProfile({ ...profile, firstName: e.target.value })}
                    className="field"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="account-last-name">Last name</label>
                  <input id="account-last-name"
                    type="text"
                    value={profile.lastName}
                    onChange={(e) => setProfile({ ...profile, lastName: e.target.value })}
                    className="field"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="account-mobile-number">Mobile number</label>
                  <input id="account-mobile-number"
                    type="tel"
                    value={profile.mobile}
                    onChange={(e) => setProfile({ ...profile, mobile: e.target.value })}
                    className="field"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="account-email-address">Email Address</label>
                  <input id="account-email-address"
                    type="email"
                    disabled
                    value={currentUser.email}
                    className="field"
                  />
                  <span className="text-xs text-stone-500 dark:text-stone-400 font-medium">
                    Contact us to change your email.
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="account-account-type">Account type</label>
                  <input id="account-account-type"
                    type="text"
                    disabled
                    value={currentUser.role}
                    className="field"
                  />
                </div>

                <button
                  type="submit"
                  className="btn-primary sm:col-span-2 justify-self-start"
                >
                  {savingProfile ? "Saving…" : "Save changes"}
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
