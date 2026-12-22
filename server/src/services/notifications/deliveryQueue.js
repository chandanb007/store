/*
 * Runs emails and SMS in the background and keeps the recent activity shown
 * on the admin Notifications page (in memory: it starts empty after a restart).
 */
const RETRY_DELAYS_MS = [30 * 1000, 5 * 60 * 1000]; // two more tries after the first

const activity = [];
const record = (entry) => {
  activity.unshift({ at: new Date().toISOString(), channel: "email", ...entry });
  activity.length = Math.min(activity.length, 100);
};
const recentActivity = () => activity.slice();

// Messages with the same key go out one after another, in the order they were
// queued: a slow invoice PDF can't let "shipped" arrive before "confirmed".
const chains = new Map();
const inTurn = (key, job) => {
  if (!key) return setImmediate(job);
  const run = (chains.get(key) || Promise.resolve()).then(job, job);
  chains.set(key, run);
  run.finally(() => chains.get(key) === run && chains.delete(key));
};

/**
 * Queues one message. Never throws: failures are retried, then logged.
 * build() returns the finished message (with a "to"), or null when there's
 * nothing to send. It runs again before each retry, so switching a channel
 * off also stops messages waiting for one.
 * deliver() may throw an error with noRetry = true when trying again is
 * pointless or could send the message twice.
 */
const enqueue = ({ channel, kind, build, deliver, key }) => {
  const attempt = async (tryNumber) => {
    let message;
    try {
      message = await build();
      if (!message?.to) return;
      record({ channel, kind, ...(await deliver(message, kind)) });
    } catch (error) {
      const to = message?.to ?? "";
      const delay = RETRY_DELAYS_MS[tryNumber];
      if (delay === undefined || !message || error.noRetry) {
        console.error(`[${channel}] ${kind} failed${to ? ` for ${to}` : ""}: ${error.message}`);
        record({ channel, kind, to, status: "failed", detail: error.message });
        return;
      }
      console.warn(`[${channel}] ${kind} to ${to} failed (${error.message}), retrying in ${delay / 1000}s`);
      record({ channel, kind, to, status: "retrying", detail: `${error.message} (retrying in ${delay / 1000}s)` });
      setTimeout(() => attempt(tryNumber + 1), delay).unref();
    }
  };
  inTurn(key && `${channel}:${key}`, () => attempt(0));
};

module.exports = { enqueue, record, recentActivity };
