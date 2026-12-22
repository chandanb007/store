import { useState } from "react";
import { useDropzone } from "react-dropzone";
import { ImagePlus, Loader2, X } from "lucide-react";
import { photo } from "../../../utils/photo.js";
import { newKey } from "./options.js";
import { shrinkPhoto } from "./shrinkPhoto.js";

const MAX_SIZE = 5 * 1024 * 1024;
// The formats the server accepts (no SVG).
const ACCEPT = { "image/jpeg": [], "image/png": [], "image/webp": [], "image/gif": [], "image/avif": [] };

/** Photos of a product, or of one option (`small`). `onAdd` gets new photos, `onRemove` the photo to take away. */
export const PhotoPicker = ({ images, onAdd, onRemove, cover, onCover, small = false, label = "Add photos" }) => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPT,
    onDrop: async (files, rejected) => {
      setBusy(true);
      const ready = await Promise.all(files.map(shrinkPhoto));
      const tooBig = ready.filter((file) => file.size > MAX_SIZE);
      setProblem(
        [
          rejected.length && `${rejected.map((r) => r.file.name).join(", ")}: use a JPG, PNG, WebP, GIF or AVIF photo.`,
          tooBig.length && `${tooBig.map((file) => file.name).join(", ")}: larger than 5 MB.`,
        ].filter(Boolean).join(" "),
      );
      const good = ready.filter((file) => file.size <= MAX_SIZE);
      if (good.length) onAdd(good.map((file) => ({ key: newKey(), file, name: file.name, url: URL.createObjectURL(file) })));
      setBusy(false);
    },
  });

  const size = small ? "w-11 h-11 rounded-md" : "w-28 h-28 rounded-xl";
  return (
    <div>
      <ul className={`flex flex-wrap ${small ? "gap-1.5" : "gap-3"}`}>
        {images.map((image) => (
          <li key={image.key} className={small ? "" : "text-center"}>
            <div className={`relative ${size}`}>
              <img
                src={image.file ? image.url : photo(image.url, 240)}
                alt={image.name || "Photo"}
                className={`${size} object-cover border ${image.key === cover ? "border-gold-500 ring-2 ring-gold-500" : "border-stone-200 dark:border-stone-700"}`}
              />
              <button
                type="button"
                onClick={() => onRemove(image)}
                aria-label={`Remove photo ${image.name}`}
                className={`absolute -top-1.5 -right-1.5 ${small ? "p-0.5" : "p-1"} rounded-full bg-stone-900 text-white hover:bg-red-600 cursor-pointer`}
              >
                <X className={small ? "w-3 h-3" : "w-3.5 h-3.5"} />
              </button>
            </div>
            {onCover && (image.key === cover ? (
              <span className="text-xs font-semibold text-gold-700 dark:text-gold-400">Main photo</span>
            ) : (
              <button type="button" onClick={() => onCover(image.key)} className="text-xs text-stone-600 dark:text-stone-300 hover:underline cursor-pointer">Make main</button>
            ))}
          </li>
        ))}
        <li>
          <div
            {...getRootProps({ "aria-label": label, role: "button" })}
            className={`${size} flex flex-col items-center justify-center gap-1 border-2 border-dashed cursor-pointer text-xs text-center text-stone-600 dark:text-stone-300 ${
              isDragActive ? "border-gold-500 bg-gold-500/10" : "border-stone-300 dark:border-stone-700 hover:border-gold-500"
            }`}
          >
            <input {...getInputProps({ "aria-label": label })} />
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <ImagePlus className={small ? "w-4 h-4" : "w-6 h-6"} />}
            {!small && <span className="px-1">Drop or choose</span>}
          </div>
        </li>
      </ul>
      {problem && <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">{problem}</p>}
    </div>
  );
};
