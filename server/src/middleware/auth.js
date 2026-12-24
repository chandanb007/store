const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma.js");
const { passwordStamp } = require("../helpers/passwordStamp");
const { areasOf, can } = require("../helpers/permissions");

const auth = async (req, res, next) => {
  try {
    const [scheme, token] = String(req.headers.authorization ?? "").split(" ");

    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({
        message: "Please sign in to continue."
      });
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET,
      { algorithms: ["HS256"] }
    );

    // Blocked or removed accounts lose access straight away, even with a
    // token issued before they were blocked.
    const user = await prisma.user.findUnique({
      where: { id: Number(decoded.userId) },
      select: { isEnabled: true, role: true, permissions: true, password: true },
    });
    if (!user || !user.isEnabled) {
      return res.status(401).json({
        message: "This account has been blocked. Please contact support."
      });
    }
    // A new password signs out every device that used the old one.
    if (decoded.pv !== passwordStamp(user.password)) {
      return res.status(401).json({
        message: "Your password was changed. Please sign in again."
      });
    }

    // Role and areas come from the database, so a change applies at once.
    req.user = { userId: decoded.userId, role: user.role, areas: areasOf(user) };

    next();

  } catch (error) {
    return res.status(401).json({
      message: "Your session has expired. Please sign in again."
    });
  }
};
const allowRoles = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        message: "You don't have access to this.",
      });
    }

    next();
  };
};

// Admin pages: the owner, and staff who were given one of these areas.
const allowArea = (...areas) => (req, res, next) => {
  if (areas.some((area) => can(req.user, area))) return next();
  return res.status(403).json({ message: "You don't have access to this. Ask the store's owner." });
};

module.exports = {auth, allowRoles, allowArea};