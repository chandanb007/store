import React, { useState } from "react";
import { Package } from "lucide-react";
import { photo } from "../utils/photo.js";

// Pictures of a product or option, the main one first.
export const imagesOf = (media) =>
  [...(media ?? [])].sort((a, b) => b.isPrimary - a.isPrimary || a.sortOrder - b.sortOrder).map((m) => m.media?.url).filter(Boolean);

export const Gallery = ({ images, title }) => {
  const [index, setIndex] = useState(0);
  const image = images[index] ?? images[0];
  return (
    <div className="space-y-3">
      <div className="aspect-square rounded-2xl overflow-hidden bg-stone-100 dark:bg-stone-800 flex items-center justify-center">
        {image ? <img src={photo(image, 1600)} alt={title} className="w-full h-full object-contain" /> : <Package className="w-14 h-14 text-stone-500 dark:text-stone-400" />}
      </div>
      {images.length > 1 && (
        <div className="flex gap-2.5 overflow-x-auto p-1">
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Show picture ${i + 1} of ${images.length}`}
              aria-pressed={src === image}
              className={`w-18 h-18 shrink-0 rounded-lg overflow-hidden ring-2 ${src === image ? "ring-stone-900 dark:ring-stone-100" : "ring-transparent opacity-70 hover:opacity-100"}`}
            >
              <img src={photo(src, 240)} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
