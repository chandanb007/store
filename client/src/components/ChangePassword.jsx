import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { changePassword } from "../services/authService.js";
import { useApp } from "../contexts/AppContext.jsx";

const inputClass =
  "w-full px-3.5 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-medium focus:outline-none focus:ring-1 focus:ring-gold-500";
const EMPTY = { currentPassword: "", newPassword: "", confirm: "" };

// Changing the password signs out every other device.
export const ChangePassword = () => {
  const { addNotification } = useApp();
  const [form, setForm] = useState(EMPTY);
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const change = (name) => (e) => {
    setForm((prev) => ({ ...prev, [name]: e.target.value }));
    setError("");
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (form.newPassword.length < 8) return setError("Use at least 8 characters for your new password.");
    if (form.newPassword !== form.confirm) return setError("The new passwords don't match.");
    setSaving(true);
    try {
      const response = await changePassword(form.currentPassword, form.newPassword);
      // The old token stops working, so keep this device signed in with the new one.
      localStorage.setItem("token", response.data.data.token);
      setForm(EMPTY);
      addNotification("success", response.data.message);
    } catch (err) {
      setError(err.response?.data?.message || "Your password couldn't be changed. Please try again.");
    }
    setSaving(false);
  };

  const field = (name, label, autoComplete) => (
    <label className="space-y-1.5 block">
      <span>{label}</span>
      <input
        type={show ? "text" : "password"}
        required
        maxLength={72}
        autoComplete={autoComplete}
        value={form[name]}
        onChange={change(name)}
        className={inputClass}
      />
    </label>
  );

  return (
    <div className="bg-white dark:bg-stone-900 border border-stone-100/45 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-sm space-y-6">
      <h2 className="font-serif text-lg font-bold pb-2 border-b border-stone-100 dark:border-stone-800 dark:text-white">
        Password
      </h2>
      <form onSubmit={submit} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs font-semibold text-stone-500 dark:text-stone-400">
        <div className="sm:col-span-2">{field("currentPassword", "Current password", "current-password")}</div>
        {field("newPassword", "New password (at least 8 characters)", "new-password")}
        {field("confirm", "New password again", "new-password")}
        <label className="sm:col-span-2 inline-flex items-center gap-2 cursor-pointer w-fit">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="accent-gold-600" />
          {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />} Show passwords
        </label>
        {error && <p role="alert" className="sm:col-span-2 text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}
        <p className="sm:col-span-2 text-[11px] font-medium">You'll stay signed in here. Other phones and computers will be signed out.</p>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-gold-400 hover:bg-gold-500 text-stone-950 font-bold rounded-xl text-xs uppercase tracking-wider sm:col-span-2 cursor-pointer disabled:opacity-60"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />} Change password
        </button>
      </form>
    </div>
  );
};
