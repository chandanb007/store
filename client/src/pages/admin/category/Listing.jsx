import React from "react";
import { ArchiveRestore, Edit2, Eye, EyeOff, Trash2 } from "lucide-react";
import Pagination from "../../common/Pagination.jsx";
import Filters from "../../common/Filters.jsx";
import { iconButton, inputClass, panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";
import { PictureField } from "./PictureField.jsx";
import { CategoryPicture } from "../../../components/CategoryPicture.jsx";

const STATE = {
  deleted: ["Deleted", "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300"],
  hidden: ["Hidden", "bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300"],
  shown: ["In store", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"],
};

const Listing = ({
  categories, handleSaveRename, updatedCatName, setUpdatedCatName, updatedCatDes, setUpdatedCatDes, setEditingCatId, toggleCategoryDisabled,
  handleStartRename, handleConfirmDelete, editingCatId, handleRestoreCategory, filters, filterConfig, handleFilterChange, handleClearFilters,
  handleApplyFilters, handlePageChange, updatedPicture, setUpdatedPicture, saving,
}) => {
  const list = categories?.categories;
  const pagination = categories?.pagination;
  return (
    <div className="lg:col-span-8 space-y-4 min-w-0">
      <Filters filters={filterConfig} values={filters} onChange={handleFilterChange} onApply={handleApplyFilters} onClear={handleClearFilters} />

      <ul className={`${panelClass} divide-y divide-stone-200 dark:divide-stone-800`}>
        {list?.map((cat) => {
          if (editingCatId === cat.id) {
            return (
              <li key={cat.id} className="p-4">
                <form onSubmit={handleSaveRename} className="space-y-3">
                  <input type="text" required aria-label="Name" value={updatedCatName} onChange={(e) => setUpdatedCatName(e.target.value)} className={inputClass} />
                  <textarea rows="2" aria-label="Description" value={updatedCatDes} placeholder="Description (optional)" onChange={(e) => setUpdatedCatDes(e.target.value)} className={inputClass} />
                  <PictureField picture={updatedPicture} onChange={setUpdatedPicture} />
                  <div className="flex gap-2">
                    <button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save"}</button>
                    <button type="button" onClick={() => setEditingCatId(null)} className={secondaryButton}>Cancel</button>
                  </div>
                </form>
              </li>
            );
          }
          const [label, tone] = STATE[cat.deletedAt ? "deleted" : cat.status ? "shown" : "hidden"];
          return (
            <li key={cat.id} className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="w-14 aspect-[4/3] shrink-0 rounded-lg overflow-hidden bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-500 dark:text-stone-400">
                <CategoryPicture image={cat.image} width={240} iconClass="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                  <span className="break-words min-w-0 capitalize">{cat.name}</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs ${tone}`}>{label}</span>
                </p>
                {cat.description && <p className="text-sm text-stone-600 dark:text-stone-300 line-clamp-1">{cat.description}</p>}
                <p className="text-xs text-stone-600 dark:text-stone-400">{cat.productCount} product{cat.productCount === 1 ? "" : "s"}</p>
              </div>
              <div className="flex items-center shrink-0">
                <button type="button" onClick={() => toggleCategoryDisabled(cat.id, !cat.status)} aria-label={`${cat.status ? "Hide" : "Show"} ${cat.name}`} title={cat.status ? "Hide from the store" : "Show in the store"} className={iconButton}>
                  {cat.status ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
                <button type="button" onClick={() => handleStartRename(cat.id, cat.name, cat.description, cat.image)} aria-label={`Edit ${cat.name}`} title="Edit" className={iconButton}>
                  <Edit2 className="w-4 h-4" />
                </button>
                {cat.deletedAt == null
                  ? <button type="button" onClick={() => handleConfirmDelete(cat.id)} aria-label={`Delete ${cat.name}`} title="Delete" className={`${iconButton} hover:text-red-600 dark:hover:text-red-400`}><Trash2 className="w-4 h-4" /></button>
                  : <button type="button" onClick={() => handleRestoreCategory(cat.id)} aria-label={`Restore ${cat.name}`} title="Restore" className={iconButton}><ArchiveRestore className="w-4 h-4" /></button>}
              </div>
            </li>
          );
        })}
        {list?.length === 0 && <li className="py-10 text-center text-sm text-stone-600 dark:text-stone-400">No categories found.</li>}
      </ul>
      {list?.length > 0 && (
        <Pagination currentPage={pagination?.page} totalPages={pagination?.totalPages} onPageChange={handlePageChange} totalItems={pagination?.total} pageSize={pagination?.pageSize} />
      )}
    </div>
  );
};

export default Listing;
