import { useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { PICTURE_TYPES, readyToSend } from "../utils/pictureFile.js";

/** Adds, changes or removes a person's photo straight away. onUpload(file) and onRemove() do the saving. */
export const PhotoButtons = ({ hasPhoto, onUpload, onRemove, className = "btn-outline" }) => {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const run = async (work) => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      await work();
    } catch (error) {
      setProblem(error.response?.data?.message || (error.isAxiosError ? "The photo couldn't be saved. Please try again." : error.message));
    }
    setBusy(false);
  };
  const choose = (e) => {
    const [file] = e.target.files;
    e.target.value = ""; // so the same file can be chosen again
    if (file) run(async () => onUpload(await readyToSend(file)));
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input ref={input} type="file" accept={PICTURE_TYPES} onChange={choose} className="hidden" aria-label="Photo" tabIndex={-1} />
        <button type="button" disabled={busy} onClick={() => input.current.click()} className={className}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />} {busy ? "Saving…" : hasPhoto ? "Change photo" : "Add photo"}
        </button>
        {hasPhoto && <button type="button" disabled={busy} onClick={() => run(onRemove)} className={className}><Trash2 className="w-4 h-4" /> Remove photo</button>}
      </div>
      {problem && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{problem}</p>}
    </div>
  );
};
