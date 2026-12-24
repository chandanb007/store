import { useState } from "react";
import { Mail, MessageSquareText } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as notificationService from "../../../services/admin/notificationService.js";
import { panelClass } from "./styles.js";

const SMS_PROVIDERS = { fast2sms: "Fast2SMS", msg91: "MSG91", twilio: "Twilio" };

/** Turns all emails or all SMS on or off. Saves at once. */
export const ChannelSwitches = ({ channels, provider, smsProvider, onSaved }) => {
  const { addNotification } = useApp();
  const [busy, setBusy] = useState("");

  const toggle = async (key, name) => {
    setBusy(key);
    try {
      const response = await notificationService.saveChannels({ [key]: !channels[key] });
      onSaved(response.data.data);
      addNotification("success", `${name} notifications switched ${response.data.data[key] ? "on" : "off"}.`);
    } catch (err) {
      addNotification("error", err.response?.data?.message || "The switch couldn't be saved.");
    }
    setBusy("");
  };

  const emailText = !channels.email
    ? "Customers get no emails, except password reset links."
    : provider.mode === "smtp"
      ? `Sent through ${provider.host}${provider.redirectTo ? `, all to the test inbox ${provider.redirectTo}` : ""}.`
      : "Saved to the outbox, not sent. Set up an email provider to send them.";
  const smsText = !channels.sms
    ? "Customers get no SMS."
    : smsProvider.name === "outbox"
      ? "Saved to the outbox, not sent. Set up an SMS provider to send them."
      : `Sent through ${SMS_PROVIDERS[smsProvider.name]}${smsProvider.redirectTo ? `, all to the test phone ${smsProvider.redirectTo}` : ""}.`;

  return (
    <div className="grid sm:grid-cols-2 gap-3">
      {[
        { key: "email", name: "Email", Icon: Mail, text: emailText },
        { key: "sms", name: "SMS", Icon: MessageSquareText, text: smsText },
      ].map(({ key, name, Icon, text }) => {
        const on = channels[key];
        return (
          <div key={key} className={`${panelClass} p-4 flex items-start gap-3`}>
            <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${on ? "text-gold-700 dark:text-gold-400" : "text-stone-500 dark:text-stone-400"}`} />
            <div className="flex-1 min-w-0">
              <p id={`channel-${key}`} className="text-sm font-semibold text-stone-900 dark:text-stone-100">{name} notifications</p>
              <p className="text-xs text-stone-500 dark:text-stone-400 break-words">{text}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-labelledby={`channel-${key}`}
              disabled={busy === key}
              onClick={() => toggle(key, name)}
              className="shrink-0 inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <span className="text-xs font-semibold text-stone-600 dark:text-stone-300">{on ? "On" : "Off"}</span>
              <span className={`relative w-10 h-6 rounded-full transition-colors ${on ? "bg-emerald-600" : "bg-stone-300 dark:bg-stone-700"}`}>
                <span className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${on ? "translate-x-4" : ""}`} />
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
};
