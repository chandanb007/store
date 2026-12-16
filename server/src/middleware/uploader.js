const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { randomUUID } = require("crypto");

// Photo formats only. SVG is left out: it can carry scripts.
const IMAGE_TYPES = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
};

const unsupportedFile = () => {
  const error = new Error("Only JPG, PNG, WebP, GIF or AVIF images can be uploaded.");
  error.code = "UNSUPPORTED_FILE";
  return error;
};

const createUploader = (folder) => {
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      const now = new Date();
      const uploadPath = path.join(
        "uploads",
        folder,
        now.getFullYear().toString(),
        String(now.getMonth() + 1).padStart(2, "0"),
      );

      fs.mkdirSync(uploadPath, { recursive: true });

      cb(null, uploadPath);
    },

    filename: (req, file, cb) => {
      // The extension comes from the checked type, never the uploaded name.
      const filename = `${randomUUID()}${IMAGE_TYPES[file.mimetype]}`;

      req.uploadedFiles ??= [];

      req.uploadedFiles.push({
        originalName: file.originalname,
        fileName: filename,
      });

      cb(null, filename);
    },
  });

  return multer({
    storage,
    limits: {
      fileSize: 5 * 1024 * 1024, // 5 MB
      files: 50,
      fields: 200,
    },
    fileFilter(req, file, cb) {
      if (!IMAGE_TYPES[file.mimetype]) {
        return cb(unsupportedFile());
      }
      cb(null, true);
    },
  });
};

module.exports = {
  createUploader,
};
