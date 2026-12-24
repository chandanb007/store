import { useState } from "react";
import { Image } from "lucide-react";
import { photo } from "../utils/photo.js";

/** The picture uploaded for a category, or a placeholder. Fills the box it is in. */
export const CategoryPicture = ({ image, width = 800, className = "", iconClass = "w-10 h-10" }) => {
  const [broken, setBroken] = useState(null); // the address that couldn't be shown
  return image && image !== broken
    ? <img src={photo(image, width)} alt="" loading="lazy" onError={() => setBroken(image)} className={`w-full h-full object-cover ${className}`} />
    : <Image aria-hidden="true" className={`text-stone-400 dark:text-stone-500 ${iconClass}`} />;
};
