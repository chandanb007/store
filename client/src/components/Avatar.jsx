import { useState } from "react";
import { User } from "lucide-react";
import { photo as sized } from "../utils/photo.js";

/** A person's photo, or a placeholder. Their name is always written next to it, so it has no text of its own. */
export const Avatar = ({ photo, className = "w-8 h-8" }) => {
  const [broken, setBroken] = useState(null); // the address that couldn't be shown
  return (
    <span aria-hidden="true" className={`shrink-0 rounded-full overflow-hidden bg-stone-200 dark:bg-stone-700 text-stone-600 dark:text-stone-300 flex items-center justify-center ${className}`}>
      {photo && photo !== broken
        ? <img src={sized(photo, 240)} alt="" onError={() => setBroken(photo)} className="w-full h-full object-cover" />
        : <User className="w-3/5 h-3/5" />}
    </span>
  );
};
