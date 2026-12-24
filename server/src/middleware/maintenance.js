const AppError = require("../utils/appError.js");

/*
 * Closes the store for the moment in which its database is replaced, so no
 * order lands in the old one after it was saved. Visitors get "try again".
 */
let closed = false;
let active = 0;
/** Counts a request as running until its answer is sent. False while the store is closed. */
const enter = (res) => {
  if (closed) return false;
  active += 1;
  res.once("close", () => { active -= 1; });
  return true;
};
const gate = (req, res, next) => {
  if (!enter(res)) {
    res.setHeader("Retry-After", "10");
    return res.status(503).json({ success: false, message: "The store is being restored from a backup. Please try again in a minute." });
  }
  next();
};

/** Runs the job with the store closed, once the other requests are done. Called from a request itself. */
const whileClosed = async (job, patience = 10000) => {
  closed = true;
  try {
    const until = Date.now() + patience;
    while (active > 1) {
      if (Date.now() > until) throw new AppError("The store is busy right now. Try again in a moment.", 503);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return await job();
  } finally {
    closed = false;
  }
};

module.exports = { gate, enter, whileClosed };
