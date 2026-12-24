import React from "react";
import { AlertCircle, AlertTriangle, CheckCircle, Info, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useApp } from "../contexts/AppContext.jsx";

const ICONS = {
  success: [CheckCircle, "text-emerald-600 dark:text-emerald-400"],
  error: [AlertTriangle, "text-red-600 dark:text-red-400"],
  warning: [AlertCircle, "text-amber-600 dark:text-amber-400"],
};

export const NotificationToast = () => {
  const { notifications, removeNotification } = useApp();
  return (
    <div role="status" aria-live="polite" className="fixed bottom-4 inset-x-4 sm:left-auto sm:right-6 sm:bottom-6 sm:w-96 z-[60] flex flex-col gap-3 pointer-events-none">
      <AnimatePresence>
        {notifications.map(({ id, type, message }) => {
          const [Icon, colour] = ICONS[type] ?? [Info, "text-sky-600 dark:text-sky-400"];
          return (
            <motion.div
              key={id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              transition={{ duration: 0.2 }}
              className="pointer-events-auto flex items-center gap-3 pl-4 pr-1.5 py-1.5 bg-white dark:bg-stone-900 shadow-xl rounded-xl border border-stone-200 dark:border-stone-700"
            >
              <Icon aria-hidden="true" className={`w-5 h-5 shrink-0 ${colour}`} />
              <p className="flex-1 min-w-0 py-1.5 text-sm font-medium break-words text-stone-800 dark:text-stone-100">{message}</p>
              <button type="button" onClick={() => removeNotification(id)} aria-label="Dismiss" className="btn-icon shrink-0">
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
