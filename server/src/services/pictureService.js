const fs = require("fs/promises");
const path = require("path");
const { randomUUID } = require("crypto");
const multer = require("multer");
const sharp = require("sharp");
const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError.js");
const { deleteMediaFile } = require("./mediaService.js");

/*
 * The one picture of a person or a category. Every upload is made again as a
 * WebP file, which also drops the place and phone details phones put inside.
 */
const KINDS = {
  people: { model: "user", field: "photo", resize: { width: 480, height: 480, fit: "cover" } },
  categories: { model: "category", field: "image", resize: { width: 1600, height: 1600, fit: "inside", withoutEnlargement: true } },
};

// Kept in memory until the rest of the request has been accepted.
const uploadPicture = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10, fieldSize: 20 * 1024 },
  fileFilter(req, file, done) {
    if (/^image\/(jpeg|png|webp|avif|gif)$/.test(file.mimetype)) return done(null, true);
    return done(Object.assign(new Error("Only JPG, PNG, WebP, GIF or AVIF images can be uploaded."), { code: "UNSUPPORTED_FILE" }));
  },
}).single("image");

/** Checks an uploaded picture and makes the copy to keep. Nothing is saved yet. */
const preparePicture = async (kind, file) => {
  if (!file) return null;
  try {
    return await sharp(file.buffer, { limitInputPixels: 60e6 }).rotate().resize(KINDS[kind].resize).webp({ quality: 84 }).toBuffer();
  } catch {
    throw new AppError("This isn't a photo we can read. Please choose another file.", 400);
  }
};

const removeFile = (key) => deleteMediaFile(key).catch((error) => console.error(`[pictures] ${key} wasn't deleted: ${error.message}`));

/**
 * Makes `picture` (from preparePicture, or null for none) the one of a person
 * or category, and deletes the one it replaces.
 */
const setPicture = async (kind, id, picture) => {
  const { model, field } = KINDS[kind];
  let key = null;
  if (picture) {
    const now = new Date();
    const folder = path.posix.join("uploads", kind, String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, "0"));
    key = path.posix.join(folder, `${randomUUID()}.webp`);
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(key, picture);
  }
  let old;
  try {
    old = await prisma.$transaction(async (tx) => {
      const before = await tx[model].findUnique({ where: { id: Number(id) }, select: { [field]: true } });
      if (!before) throw new AppError("This no longer exists.", 404);
      await tx[model].update({ where: { id: Number(id) }, data: { [field]: key } });
      return before[field];
    });
  } catch (error) {
    if (key) await removeFile(key);
    throw error;
  }
  if (old) await removeFile(old);
  return key;
};

/** For a request that only sends a photo of a person. */
const setPersonPhoto = async (id, file) => {
  if (!file) throw new AppError("Choose a photo first.", 400);
  return setPicture("people", id, await preparePicture("people", file));
};
const removePersonPhoto = (id) => setPicture("people", id, null);

module.exports = { uploadPicture, preparePicture, setPicture, setPersonPhoto, removePersonPhoto };
