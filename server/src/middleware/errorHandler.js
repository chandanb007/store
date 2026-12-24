// Prisma errors that are the user's input, not a server fault.
const prismaClientError = (err) => {
  if (err.code === "P2002") {
    // Slugs are made from a product's title or a category's name, so a slug
    // clash means that title or name is taken.
    const slugSource = err.meta?.modelName === "Category" ? "name" : "title";
    // Prisma 7 names the fields inside driverAdapterError.
    const target = err.meta?.target ?? err.meta?.driverAdapterError?.cause?.constraint?.fields ?? [];
    const fields = [].concat(target)
      .map((field) => (field === "slug" ? slugSource : field))
      .join(", ");
    return { statusCode: 400, message: `${fields || "This value"} is already used. Please choose another.` };
  }
  // Many orders at once: this one waited too long for its turn. Nothing was saved.
  if (err.code === "P1008" || err.code === "P2028") {
    return { statusCode: 503, message: "The store is very busy right now. Please try again in a moment." };
  }
  if (err.code === "P2025") {
    return { statusCode: 404, message: "The record was not found." };
  }
  return null;
};

// Errors raised by Express and multer before a route runs.
const requestError = (err) => {
  if (err.type === "entity.parse.failed") {
    return { statusCode: 400, message: "The request body isn't valid JSON." };
  }
  if (err.type === "entity.too.large") {
    return { statusCode: 413, message: "The request is too large." };
  }
  if (err.name === "MulterError") {
    const message = err.code === "LIMIT_FILE_SIZE"
      ? "Each image must be 5 MB or smaller."
      : "The upload couldn't be read. Please try again.";
    return { statusCode: 400, message };
  }
  if (err.code === "UNSUPPORTED_FILE") {
    return { statusCode: 400, message: err.message };
  }
  return null;
};

const errorHandler = (err, req, res, next) => {
  const known = prismaClientError(err) || requestError(err);
  if (known) {
    return res.status(known.statusCode).json({ success: false, message: known.message });
  }

  const statusCode = Number(err.statusCode || err.status) || 500;
  // 4xx errors, and those marked `expose` (another service is down), are raised
  // on purpose with a message meant for the user.
  if (statusCode < 500 || err.expose === true) {
    return res.status(statusCode).json({ success: false, message: err.message });
  }

  // Server faults: log the details, show them only while debugging.
  console.error(`[${req.method} ${req.originalUrl}]`, err);
  res.status(statusCode).json({
    success: false,
    message: process.env.DEBUG === "TRUE"
      ? err.message
      : "Something went wrong, please try again later.",
  });
};

module.exports = {
  errorHandler,
};
