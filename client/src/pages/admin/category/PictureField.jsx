import { useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { photo } from "../../../utils/photo.js";
import { PICTURE_TYPES, readyToSend } from "../../../utils/pictureFile.js";
import { hintClass, labelClass, secondaryButton } from "../notifications/styles.js";

/** The picture of a category: { url, file } where `file` is one not saved yet, or null. */
export const PictureField = ({ picture, onChange }) => {
  const input = useRef(null);
  const [problem, setProblem] = useState("");

  const choose = async (e) => {
    const [chosen] = e.target.files;
    e.target.value = ""; // so the same file can be chosen again
    if (!chosen) return;
    try {
      const file = await readyToSend(chosen);
      setProblem("");
      onChange({ file, url: URL.createObjectURL(file) });
    } catch (error) {
      setProblem(error.message);
    }
  };

  return (
    <div role="group" aria-label="Picture">
      <span className={labelClass}>Picture (optional)</span>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => input.current.click()} aria-label={picture ? "Change picture" : "Add picture"} className={`w-32 aspect-[4/3] rounded-xl overflow-hidden flex items-center justify-center cursor-pointer text-stone-600 dark:text-stone-300 bg-stone-50 dark:bg-stone-950 hover:bg-stone-100 dark:hover:bg-stone-800 border ${picture ? "border-stone-200 dark:border-stone-700" : "border-dashed border-stone-400 dark:border-stone-600"}`}>
          {picture ? <img src={picture.file ? picture.url : photo(picture.url, 240)} alt="" className="w-full h-full object-cover" /> : <ImagePlus className="w-6 h-6" />}
        </button>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => input.current.click()} className={secondaryButton}>{picture ? "Change" : "Choose a picture"}</button>
          {picture && <button type="button" onClick={() => onChange(null)} className={secondaryButton}>Remove</button>}
        </div>
        <input ref={input} type="file" accept={PICTURE_TYPES} onChange={choose} className="hidden" aria-label="Picture file" tabIndex={-1} />
      </div>
      {problem && <p role="alert" className="mt-1 text-sm font-semibold text-red-700 dark:text-red-400">{problem}</p>}
      <p className={hintClass}>Shown on the home page and the category's page. Without one, the home page shows a placeholder.</p>
    </div>
  );
};
