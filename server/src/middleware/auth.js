const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma.js");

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
      select: { isEnabled: true, role: true },
    });
    if (!user || !user.isEnabled) {
      return res.status(401).json({
        message: "This account has been blocked. Please contact support."
      });
    }

    // The role comes from the database, so a role change applies at once.
    req.user = { ...decoded, role: user.role };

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

module.exports = {auth, allowRoles};