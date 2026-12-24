const prisma = require("../config/prisma.js");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const AppError = require("../utils/appError");
const { passwordStamp } = require("../helpers/passwordStamp");
const notify = require("./notifications/notificationService.js");
const { areasOf } = require("../helpers/permissions.js");
const { buildMediaUrl } = require("../helpers/urlHelper.js");
const pictures = require("./pictureService.js");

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

const PUBLIC_USER = { id: true, firstName: true, lastName: true, email: true, mobile: true, role: true, permissions: true, photo: true };
// What the browser gets: the areas as a list, never the password hash.
const forBrowser = (user) =>
  user && { ...Object.fromEntries(Object.keys(PUBLIC_USER).filter((key) => key !== "permissions").map((key) => [key, user[key]])), photo: buildMediaUrl(user.photo), areas: areasOf(user) };

// In place of a password hash until an invited person chooses a password.
// No password matches it.
const NOT_SET = "!";

// The body has already been checked by validators/authValidator.js.
const register = async (data) => {
  const hashedPassword = await bcrypt.hash(data.password, HASH_ROUNDS);
  // Only safe fields go back: never the password hash.
  const user = await prisma.user.create({
    data: {
      firstName: data.firstName,
      lastName: data.lastName || null,
      mobile: data.mobile || null,
      email: data.email,
      password: hashedPassword,
    },
    select: PUBLIC_USER,
  });
  notify.welcome(user.id);
  return forBrowser(user);
};

const login = async ({ email, password }) => {
  const user = await prisma.user.findUnique({ where: { email } });

  const hash = user && !user.password.startsWith(NOT_SET) ? user.password : DUMMY_HASH;
  const isMatch = await bcrypt.compare(password, hash);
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
    user: forBrowser(user),
  };
};

const me = async (data) => {
  return forBrowser(await prisma.user.findUnique({
    where: { id: Number(data.userId) },
    select: PUBLIC_USER,
  }));
};

const updateMe = async (userId, changes) => {
  const data = {};
  if (changes.firstName !== undefined) data.firstName = changes.firstName;
  if (changes.lastName !== undefined) data.lastName = changes.lastName || null;
  if (changes.mobile !== undefined) data.mobile = changes.mobile || null;
  return forBrowser(await prisma.user.update({
    where: { id: Number(userId) },
    data,
    select: PUBLIC_USER,
  }));
};

const setPhoto = async (userId, file) => {
  await pictures.setPersonPhoto(userId, file);
  return me({ userId });
};
const removePhoto = async (userId) => {
  await pictures.removePersonPhoto(userId);
  return me({ userId });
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

// ---------- forgotten passwords ----------

const RESET_MINUTES = 30;
// Reset links are signed with their own key, so one can never be used as a
// sign-in token (or the other way round).
const resetKey = () =>
  crypto.createHmac("sha256", process.env.JWT_SECRET).update("password-reset-link").digest();

// The link carries a fingerprint of the current password, so it stops working
// as soon as the password changes: each link works once.
const passwordSetupToken = (user, expiresIn) =>
  jwt.sign({ sub: String(user.id), pv: passwordStamp(user.password) }, resetKey(), {
    algorithm: "HS256",
    expiresIn,
  });

// Always answers the same way, quickly, whether or not the email is
// registered: the reply must not reveal who has an account.
const requestPasswordReset = ({ email }) => {
  setImmediate(async () => {
    try {
      const user = await prisma.user.findUnique({ where: { email }, select: { id: true, password: true, isEnabled: true } });
      if (!user || !user.isEnabled) return;
      notify.passwordReset(user.id, passwordSetupToken(user, `${RESET_MINUTES}m`), RESET_MINUTES);
    } catch (error) {
      console.error(`[auth] password reset for ${email} failed: ${error.message}`);
    }
  });
};

const INVALID_LINK = "This reset link has expired or was already used. Ask for a new one.";

// Sets the new password. Every device signed in with the old one is signed out.
const resetPassword = async ({ token, password }) => {
  let claims;
  try {
    claims = jwt.verify(token, resetKey(), { algorithms: ["HS256"] });
  } catch {
    throw new AppError(INVALID_LINK, 400);
  }
  const user = await prisma.user.findUnique({ where: { id: Number(claims.sub) } });
  if (!user || claims.pv !== passwordStamp(user.password)) {
    throw new AppError(INVALID_LINK, 400);
  }
  if (!user.isEnabled) {
    throw new AppError("This account has been blocked. Please contact support.", 403);
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { password: await bcrypt.hash(password, HASH_ROUNDS) },
  });
  // The page signs in with the new password, which also moves a guest cart over.
  return { email: user.email };
};

module.exports = {
  NOT_SET,
  passwordSetupToken,
  requestPasswordReset,
  resetPassword,
  changePassword,
  register,
  login,
  me,
  updateMe,
  setPhoto,
  removePhoto,
};
