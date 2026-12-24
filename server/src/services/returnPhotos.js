const fs = require("fs/promises");
const path = require("path");
const { randomUUID } = require("crypto");
const sharp = require("sharp");
const AppError = require("../utils/appError.js");

// Photos of returned items show people's homes, so they aren't in /uploads:
// only the customer and the store's orders team can open them.
const FOLDER = process.env.RETURN_PHOTOS_DIR || path.join(__dirname, "../../data/return-photos");

/** Re-made as a plain JPG, which also drops the place and phone details inside. */
const preparePhotos = (files = []) =>
  Promise.all(files.map(async (file) => {
    try {
      return await sharp(file.buffer, { limitInputPixels: 60e6 }).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    } catch {
      throw new AppError("One of the files isn't a photo we can read. Please choose another.", 400);
    }
  }));

const storePhotos = async (buffers) => {
  await fs.mkdir(FOLDER, { recursive: true });
  return Promise.all(buffers.map(async (buffer) => {
    const name = `${randomUUID()}.jpg`;
    await fs.writeFile(path.join(FOLDER, name), buffer);
    return name;
  }));
};
const removePhotos = (names) => Promise.all(names.map((name) => fs.unlink(path.join(FOLDER, path.basename(name))).catch(() => {})));
const readPhoto = async (name) => {
  try {
    return await fs.readFile(path.join(FOLDER, path.basename(name)));
  } catch {
    throw new AppError("This photo is no longer here.", 404);
  }
};

module.exports = { preparePhotos, storePhotos, removePhotos, readPhoto };
