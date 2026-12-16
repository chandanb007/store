const prisma = require("../config/prisma.js");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const AppError = require("../utils/appError");

// A valid bcrypt hash of a random value, compared when no account matches so
// the response time doesn't reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString("hex"), 10);

const PUBLIC_USER = { id: true, firstName: true, lastName: true, email: true, mobile: true, role: true };

// The body has already been checked by validators/authValidator.js.
const register = async (data) => {
  const hashedPassword = await bcrypt.hash(data.password, 10);
  // Only safe fields go back: never the password hash.
  return prisma.user.create({
    data: {
      firstName: data.firstName,
      lastName: data.lastName || null,
      mobile: data.mobile || null,
      email: data.email,
      password: hashedPassword,
    },
    select: PUBLIC_USER,
  });
};

const login = async ({ email, password }) => {
  const user = await prisma.user.findUnique({ where: { email } });

  const isMatch = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
  if (!user || !isMatch) {
    throw new AppError("Invalid email or password", 401);
  }

  // Checked after the password, so it doesn't reveal which emails exist.
  if (!user.isEnabled) {
    throw new AppError("This account has been blocked. Please contact support.", 403);
  }

  const token = jwt.sign(
    { userId: user.id, role: user.role },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "7d" },
  );

  return {
    token,
    // Everything the profile form shows: a missing field would be saved as empty.
    user: Object.fromEntries(Object.keys(PUBLIC_USER).map((key) => [key, user[key]])),
  };
};

const me = async (data) => {
  return prisma.user.findUnique({
    where: { id: Number(data.userId) },
    select: PUBLIC_USER,
  });
};

const updateMe = async (userId, changes) => {
  const data = {};
  if (changes.firstName !== undefined) data.firstName = changes.firstName;
  if (changes.lastName !== undefined) data.lastName = changes.lastName || null;
  if (changes.mobile !== undefined) data.mobile = changes.mobile || null;
  return prisma.user.update({
    where: { id: Number(userId) },
    data,
    select: PUBLIC_USER,
  });
};

module.exports = {
  register,
  login,
  me,
  updateMe,
};
