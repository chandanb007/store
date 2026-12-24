import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";
import { resetPassword } from "../services/authService.js";

const inputClass =
  "w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none focus:ring-2 focus:ring-gold-500/30";

// The link from the email: /reset-password#token=...
// The token is after the #, which the browser never sends to any server.
const readHash = (name) => new URLSearchParams(window.location.hash.slice(1)).get(name) || "";

export const ResetPassword = () => {
  const { login, addNotification, currentUser } = useApp();
  const navigate = useNavigate();
  const [token] = useState(() => readHash("token"));
  const [invited] = useState(() => Boolean(readHash("welcome"))); // a new staff member
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);

  // Take the token out of the address bar, so it isn't left in the history
  // or copied along with the address.
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) return setError("Use at least 8 characters for your new password.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError("");
    try {
      const response = await resetPassword(token, password);
      addNotification("success", invited ? "Your password is saved." : response.data.message);
      // Sign in with the new password: this also moves a guest cart over.
      await login(response.data.data.email, password);
      navigate(invited ? "/admin" : "/account", { replace: true });
    } catch (err) {
      const message = err.response?.data?.message || "The password couldn't be reset. Please try again.";
      setError(message);
      if (err.response?.status === 400 && /expired|already used|incomplete/i.test(message)) setExpired(true);
    }
    setBusy(false);
  };

  const card = "bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-xl space-y-6";

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className={card}>
        <div className="text-center space-y-2">
          <div className="mx-auto w-12 h-12 rounded-full bg-gold-500/15 flex items-center justify-center">
            <KeyRound className="w-5 h-5 text-gold-700 dark:text-gold-400" />
          </div>
          <h1 className="page-title">{invited ? "Welcome to the team" : "Choose a new password"}</h1>
          {invited && <p className="text-sm text-stone-600 dark:text-stone-300">Choose a password for your staff account. You'll sign in with your email and this password.</p>}
          {currentUser && (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              You're signed in as {currentUser.email}. The new password is for the account the email was sent to.
            </p>
          )}
        </div>

        {!token || expired ? (
          <div role="alert" className="space-y-4 text-center">
            <p className="text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
              {token ? error : "This link is incomplete. Open it from the email again, or ask for a new one."}
            </p>
            <Link to="/account" className="btn-primary">
              Ask for a new link
            </Link>
            <p className="text-xs text-stone-500 dark:text-stone-400">On the sign-in page, choose "Forgot password?" and enter your email.</p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4 text-sm font-medium text-stone-700 dark:text-stone-300" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="reset-new">New password *</label>
              <div className="relative">
                <input
                  id="reset-new"
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={72}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} pr-11`}
                  aria-describedby="reset-hint"
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? "Hide passwords" : "Show passwords"}
                  className="absolute right-3 top-3 text-stone-500 dark:text-stone-400 hover:text-stone-600 cursor-pointer"
                >
                  {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p id="reset-hint" className="font-normal">At least 8 characters.</p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="reset-confirm">Type it again *</label>
              <input
                id="reset-confirm"
                type={show ? "text" : "password"}
                autoComplete="new-password"
                required
                maxLength={72}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={inputClass}
              />
            </div>
            {error && <p role="alert" className="px-3 py-2 rounded-lg bg-red-50 text-red-700 border border-red-200 font-medium">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="btn-primary w-full"
            >
              {busy ? "Saving…" : "Save new password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
