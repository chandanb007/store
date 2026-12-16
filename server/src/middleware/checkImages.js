const fs = require("fs/promises");
const sharp = require("sharp");

// The file type sent by the browser can be wrong, so open every uploaded photo.
// One that can't be read would show as a broken picture in the store.
const checkImages = async (req, res, next) => {
  const files = req.files ?? [];
  let unreadable = null;
  for (const file of files) {
    try {
      await sharp(file.path).metadata();
    } catch {
      unreadable = file;
      break;
    }
  }
  if (!unreadable) return next();
  await Promise.all(files.map((file) => fs.unlink(file.path).catch(() => {})));
  return res.status(400).json({
    success: false,
    message: `"${unreadable.originalname}" isn't a photo we can read. Please choose another file.`,
  });
};

module.exports = checkImages;
