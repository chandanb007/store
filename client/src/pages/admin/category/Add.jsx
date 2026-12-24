import React from "react";
import { hintClass, inputClass, labelClass, panelClass, primaryButton } from "../notifications/styles.js";
import { PictureField } from "./PictureField.jsx";

const Add = ({ handleCreate, setNewCatName, setNewCatDes, newCatName, newCatDes, newPicture, setNewPicture, saving }) => (
  <form onSubmit={handleCreate} className={`${panelClass} lg:col-span-4 p-5 space-y-4`}>
    <h2 className="font-semibold text-stone-900 dark:text-stone-100">Add a category</h2>
    <div>
      <label htmlFor="category-name" className={labelClass}>Name</label>
      <input id="category-name" type="text" required minLength={3} maxLength={200} value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="e.g. Modern ceramics" className={inputClass} />
    </div>
    <div>
      <label htmlFor="category-description" className={labelClass}>Description (optional)</label>
      <textarea id="category-description" rows="4" value={newCatDes} onChange={(e) => setNewCatDes(e.target.value)} className={inputClass} />
    </div>
    <PictureField picture={newPicture} onChange={setNewPicture} />
    <button type="submit" disabled={saving} className={`${primaryButton} w-full`}>{saving ? "Saving…" : "Add category"}</button>
    <p className={hintClass}>New categories start hidden from the store. Use the eye button in the list to show one to customers.</p>
  </form>
);

export default Add;
