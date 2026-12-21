const prisma = require("../config/prisma.js");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const AppError = require("../utils/appError");
const { passwordStamp } = require("../helpers/passwordStamp");

// bcrypt work factor: each step doubles the time needed to guess a password.
const HASH_ROUNDS = 12;

// A valid bcrypt hash of a random value, compared when no account matches so
// the response time doesn't reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString("hex"), HASH_ROUNDS);

const signToken = (user) =>
  jwt.sign(
    { userId: user.id, role: user.role, pv: passwordStamp(user.password) },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "7d" },
  );

const PUBLIC_USER = { id: true, firstName: true, lastName: true, email: true, mobile: true, role: true };

// The body has already been checked by validators/authValidator.js.
const register = async (data) => {
  const hashedPassword = await bcrypt.hash(data.password, HASH_ROUNDS);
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

  // Passwords saved with a weaker setting are upgraded at sign-in, the only
  // time the plain password is known.
  if (bcrypt.getRounds(user.password) < HASH_ROUNDS) {
    user.password = await bcrypt.hash(password, HASH_ROUNDS);
    await prisma.user.update({ where: { id: user.id }, data: { password: user.password } });
  }
  const token = signToken(user);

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

// Needs the current password. Signs out every other device; this one gets a new token.
const changePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await prisma.user.findUnique({ where: { id: Number(userId) } });
  if (!user || !(await bcrypt.compare(currentPassword, user.password))) {
    throw new AppError("Your current password is not correct.", 400);
  }
  if (await bcrypt.compare(newPassword, user.password)) {
    throw new AppError("Choose a password different from your current one.", 400);
  }
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { password: await bcrypt.hash(newPassword, HASH_ROUNDS) },
  });
  return { token: signToken(updated) };
};

module.exports = {
  changePassword,
  register,
  login,
  me,
  updateMe,
};
