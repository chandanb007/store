import { useState } from "react";
import { Link } from "react-router-dom";
import { MailX } from "lucide-react";
import { unsubscribe } from "../services/marketingService.js";

/** Opened from the link in a bulk email or SMS: /unsubscribe#token */
export const Unsubscribe = () => {
  const [token] = useState(() => window.location.hash.slice(1));
  const [state, setState] = useState("ask"); // ask | busy | done
  const [error, setError] = useState(token ? "" : "This unsubscribe link isn't complete. Open it from the message again.");
  const kind = token.split(".")[1] === "S" ? "SMS" : "emails";

  // A button, not at once: some mail programs open every link to scan it.
  const confirm = async () => {
    setState("busy");
    setError("");
    try {
      await unsubscribe(token);
      setState("done");
    } catch (err) {
      setError(err.response?.data?.message || "That didn't work. Please try again.");
      setState("ask");
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-white dark:bg-stone-900 border border-stone-100/45 dark:border-stone-800 p-6 sm:p-8 rounded-2xl shadow-xl space-y-5 text-center">
        <div className="mx-auto w-12 h-12 rounded-full bg-gold-500/15 flex items-center justify-center">
          <MailX className="w-5 h-5 text-gold-600" />
        </div>
        <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-white">
          {state === "done" ? "You're unsubscribed" : `Stop offer ${kind}?`}
        </h1>
        <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
          {state === "done"
            ? `You won't get any more offer ${kind} from us. You can turn them back on from your account page.`
            : "You'll still get updates about your orders and account."}
        </p>
        {error && <p role="alert" className="px-3 py-2 rounded-lg bg-red-50 text-red-700 border border-red-200 text-sm">{error}</p>}
        {state !== "done" && token && (
          <button type="button" onClick={confirm} disabled={state === "busy"} className="w-full py-3.5 disabled:opacity-60 bg-gold-500 hover:bg-gold-600 text-stone-950 text-xs font-bold uppercase rounded-xl tracking-wider cursor-pointer shadow-md">
            {state === "busy" ? "Saving…" : "Unsubscribe"}
          </button>
        )}
        <Link to="/" className="inline-block text-xs font-semibold underline text-stone-600 dark:text-stone-300">Go to the store</Link>
      </div>
    </div>
  );
};
