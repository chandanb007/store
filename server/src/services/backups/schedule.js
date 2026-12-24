/*
 * When automatic backups are due. Times are Indian time, wherever the server
 * is: always 5:30 ahead of UTC, with no summer time.
 *
 * schedule: { every: "day" | "week" | "month", time: "02:00", weekday: 0-6 (0 is Sunday), day: 1-28 }
 */
const AHEAD = 5.5 * 3600000;
const DAY = 86400000;

const suits = (schedule, date) =>
  schedule.every === "day" || (schedule.every === "week" ? date.getUTCDay() === schedule.weekday : date.getUTCDate() === schedule.day);

/** The scheduled time on the Indian date so many days from today, or null if that isn't a backup day. */
const slotOn = (schedule, now, days) => {
  const date = new Date(now + AHEAD + days * DAY); // its UTC fields show Indian time
  if (!suits(schedule, date)) return null;
  const [hour, minute] = schedule.time.split(":").map(Number);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour, minute) - AHEAD;
};
const find = (schedule, now, step, fits) => {
  for (let days = 0; Math.abs(days) <= 31; days += step) {
    const slot = slotOn(schedule, now, days);
    if (slot !== null && fits(slot)) return slot;
  }
  return null;
};
/** The latest scheduled time that has come. */
const lastSlot = (schedule, now) => find(schedule, now, -1, (slot) => slot <= now);
/** The first one still to come. */
const nextSlot = (schedule, now) => find(schedule, now, 1, (slot) => slot > now);

module.exports = { lastSlot, nextSlot };
