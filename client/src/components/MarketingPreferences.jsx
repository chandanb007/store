import { useEffect, useState } from "react";
import { useApp } from "../contexts/AppContext.jsx";
import { getPreferences, savePreferences } from "../services/marketingService.js";

/** Lets a customer choose whether to get offers. Saves at once. */
export const MarketingPreferences = () => {
  const { addNotification } = useApp();
  const [choice, setChoice] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let open = true;
    getPreferences().then((r) => open && setChoice(r.data.data)).catch(() => {});
    return () => {
      open = false;
    };
  }, []);
  if (!choice) return null;

  const toggle = async (key) => {
    setBusy(true);
    try {
      const response = await savePreferences({ [key]: !choice[key] });
      setChoice(response.data.data);
      addNotification("success", response.data.message);
    } catch (err) {
      addNotification("error", err.response?.data?.message || "Your choice couldn't be saved. Please try again.");
    }
    setBusy(false);
  };

  return (
    <div className="bg-white dark:bg-stone-900 border border-stone-100/45 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-sm space-y-4">
      <h2 className="font-serif text-lg font-bold pb-2 border-b border-stone-100 dark:border-stone-800 dark:text-white">Offers and news</h2>
      {[["email", "Send me offers by email"], ["sms", "Send me offers by SMS"]].map(([key, label]) => (
        <label key={key} className="flex items-center gap-2.5 text-sm text-stone-700 dark:text-stone-200 cursor-pointer w-fit">
          <input type="checkbox" checked={choice[key]} disabled={busy} onChange={() => toggle(key)} className="w-4 h-4 accent-gold-600" />
          {label}
        </label>
      ))}
      <p className="text-xs text-stone-500 dark:text-stone-400">You'll always get updates about your orders and account.</p>
    </div>
  );
};
