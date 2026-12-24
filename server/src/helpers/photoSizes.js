const fs = require("fs/promises");
const path = require("path");
const sharp = require("sharp");

/*
 * Smaller copies of uploaded photos: /uploads/<file>?w=240, 800 or 1600.
 * A copy is made the first time it is asked for and kept in data/photos; the
 * original is never changed. Only these widths exist, so nobody can fill the
 * disk by asking for every size.
 */
sharp.cache(false); // otherwise Windows keeps the original open and it can't be deleted

const WIDTHS = [240, 800, 1600];
const UPLOADS = path.join(__dirname, "../../uploads");
const COPIES = path.join(process.env.DATA_DIR || path.join(__dirname, "../../data"), "photos");
const PHOTO = /\.(jpe?g|png|webp|avif)$/i; // not GIF: it may be animated

const copyPath = (relative, width) => path.join(COPIES, String(width), `${relative}.webp`);

// Two visitors asking for the same new copy share one job.
const jobs = new Map();
const makeCopy = (relative, width) => {
  const target = copyPath(relative, width);
  if (!jobs.has(target)) {
    const job = (async () => {
      await fs.mkdir(path.dirname(target), { recursive: true });
      const temp = `${target}.${process.pid}.tmp`;
      try {
        await sharp(path.join(UPLOADS, relative))
          .rotate() // phone photos store which way is up separately
          .resize({ width, withoutEnlargement: true })
          .webp({ quality: 80 })
          .toFile(temp);
        await fs.rename(temp, target);
      } catch (error) {
        await fs.rm(temp, { force: true });
        throw error;
      }
      return target;
    })().finally(() => jobs.delete(target));
    jobs.set(target, job);
  }
  return jobs.get(target);
};

// Any request this can't answer goes on to the original file.
const servePhotoSize = async (req, res, next) => {
  const width = Number(req.query.w);
  if (!WIDTHS.includes(width) || !["GET", "HEAD"].includes(req.method)) return next();
  let relative;
  try {
    relative = path.relative(UPLOADS, path.join(UPLOADS, decodeURIComponent(req.path)));
  } catch {
    return next();
  }
  if (!PHOTO.test(relative) || relative.startsWith("..") || path.isAbsolute(relative) || relative.includes("\0")) return next();

  try {
    const target = copyPath(relative, width);
    const ready = await fs.access(target).then(() => true, () => false);
    if (!ready) await makeCopy(relative, width);
    return res.sendFile(target, { maxAge: "30d", immutable: true }, (error) => {
      if (error && !res.headersSent) next();
    });
  } catch {
    return next(); // missing or unreadable photo
  }
};

// Called when a photo is deleted. storageKey is "uploads/<file>".
const deletePhotoSizes = async (storageKey) => {
  const relative = path.relative(UPLOADS, path.resolve(storageKey));
  if (relative.startsWith("..") || path.isAbsolute(relative)) return;
  await Promise.all(WIDTHS.map((width) => fs.rm(copyPath(relative, width), { force: true })));
};

module.exports = { servePhotoSize, deletePhotoSizes, COPIES };
