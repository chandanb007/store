import { shrinkPhoto } from "../pages/admin/product/shrinkPhoto.js";

// The formats the server accepts (no SVG).
export const PICTURE_TYPES = "image/jpeg,image/png,image/webp,image/gif,image/avif";
const MAX_SIZE = 5 * 1024 * 1024;

/** Gets a chosen picture ready to send. Throws an error with a message for the user. */
export const readyToSend = async (file) => {
  if (!PICTURE_TYPES.split(",").includes(file.type)) throw new Error("Use a JPG, PNG, WebP, GIF or AVIF picture.");
  const ready = await shrinkPhoto(file);
  if (ready.size > MAX_SIZE) throw new Error("This picture is larger than 5 MB. Please choose a smaller one.");
  return ready;
};
