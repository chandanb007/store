const crypto = require("crypto");
const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError.js");
const { AREAS, writeAreas, areasOf } = require("../helpers/permissions.js");
const { NOT_SET, passwordSetupToken } = require("./authService.js");
const { buildMediaUrl } = require("../helpers/urlHelper.js");
const notify = require("./notifications/notificationService.js");
const { getProvider } = require("./notifications/notificationSettings.js");

const INVITE_DAYS = 3;
const SELECT = { id: true, firstName: true, lastName: true, email: true, role: true, permissions: true, isEnabled: true, password: true, photo: true, createdAt: true };

const forOwner = (user) => ({
  id: user.id,
  name: [user.firstName, user.lastName].filter(Boolean).join(" "),
  firstName: user.firstName,
  lastName: user.lastName,
  email: user.email,
  role: user.role,
  photo: buildMediaUrl(user.photo),
  areas: areasOf(user),
  isEnabled: user.isEnabled,
  pending: user.password.startsWith(NOT_SET), // hasn't chosen a password yet
});

const list = async () => {
  const users = await prisma.user.findMany({
    where: { role: { in: ["ADMIN", "STAFF"] } },
    select: SELECT,
    orderBy: [{ role: "asc" }, { firstName: "asc" }, { id: "asc" }],
  });
  return { areas: AREAS, team: users.map(forOwner) };
};

// Only ever a staff account: owners can't be changed from here.
const getStaff = async (id) => {
  const user = await prisma.user.findFirst({ where: { id: Number(id), role: "STAFF" }, select: SELECT });
  if (!user) throw new AppError("This staff account doesn't exist any more.", 404);
  return user;
};
const change = async (id, data) => {
  const { count } = await prisma.user.updateMany({ where: { id: Number(id), role: "STAFF" }, data });
  if (!count) throw new AppError("This staff account doesn't exist any more.", 404);
  return forOwner(await prisma.user.findUnique({ where: { id: Number(id) }, select: SELECT }));
};

// Emails the link to choose a password. It is also returned, so the owner can
// pass it on when email isn't set up.
const sendInvite = async (user) => {
  const token = passwordSetupToken(user, `${INVITE_DAYS}d`);
  notify.staffInvite(user.id, token, INVITE_DAYS);
  return {
    link: notify.staffInviteLink(token),
    emailed: (await getProvider()).mode === "smtp",
    days: INVITE_DAYS,
  };
};

/*
 * Adds a staff account. An existing customer can become staff too, once the
 * owner confirms (`convert`). Their old password stops working: only someone
 * who can open the invitation gets in, whoever registered that email before.
 */
const add = async ({ firstName, lastName, email, areas, convert }) => {
  const permissions = writeAreas(areas);
  const password = `${NOT_SET}${crypto.randomBytes(32).toString("hex")}`;
  const existing = await prisma.user.findUnique({ where: { email }, select: SELECT });
  if (existing && existing.role !== "CUSTOMER") {
    throw new AppError(existing.role === "ADMIN" ? "This email belongs to an owner account." : "This person is already on your staff.", 400);
  }
  if (existing && !existing.isEnabled) {
    throw new AppError("This email belongs to a blocked customer. Unblock them under Customers first.", 400);
  }
  if (existing && !convert) {
    throw new AppError(`${forOwner(existing).name} already has a customer account with this email.`, 409);
  }
  let id;
  if (existing) {
    const { count } = await prisma.user.updateMany({
      where: { id: existing.id, role: "CUSTOMER", isEnabled: true },
      data: { role: "STAFF", permissions, password },
    });
    if (!count) throw new AppError("This account was changed meanwhile. Please try again.", 409);
    id = existing.id;
  } else {
    ({ id } = await prisma.user.create({ data: { firstName, lastName: lastName || null, email, password, role: "STAFF", permissions }, select: { id: true } }));
  }
  const user = await getStaff(id);
  return { member: forOwner(user), invite: await sendInvite(user) };
};

const update = (id, { firstName, lastName, areas }) =>
  change(id, { firstName, lastName: lastName || null, permissions: writeAreas(areas) });

const setEnabled = (id, isEnabled) => change(id, { isEnabled });

// Takes the access away. The account stays as a customer's, with its orders.
const remove = async (id) => {
  await change(id, { role: "CUSTOMER", permissions: "" });
};

const invite = async (id) => {
  const user = await getStaff(id);
  if (!user.password.startsWith(NOT_SET)) {
    throw new AppError("This person already has a password. They can use \"Forgot password?\" on the sign-in page.", 400);
  }
  if (!user.isEnabled) throw new AppError("This account is switched off. Switch it on first.", 400);
  return sendInvite(user);
};

module.exports = { list, add, update, setEnabled, remove, invite };
