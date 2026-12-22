const LONGEST_SIDE = 2000; // the store never shows a photo larger than 1600
const SMALL_ENOUGH = 1.5 * 1024 * 1024;

/**
 * Phone photos are often above the 5 MB limit and slow to upload. Makes a
 * smaller copy of a large one. Anything that can't be read here is returned
 * as it is, for the server to check.
 */
export const shrinkPhoto = async (file) => {
  if (file.size <= SMALL_ENOUGH || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    // PNG and WebP can be see-through, which JPEG would turn black.
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.88));
    return blob && blob.size < file.size ? new File([blob], file.name, { type: blob.type }) : file;
  } catch {
    return file;
  }
};
