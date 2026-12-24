import React, { useEffect, useState } from 'react';
import { useApp } from '../../../contexts/AppContext.jsx';
import { AlertTriangle } from "lucide-react";
import { getCategoryById } from "../../../services/categoryService.js";
import Add from './Add.jsx';
import Listing from './Listing.jsx';
import Filters from '../../common/Filters.jsx';

export const AdminCategories = () => {
  const {
    categories,
    createCategory,
    updateCategory,
    deleteCategory,
    restoreCategory,
    toggleCategoryDisabled,
    loadCategories
  } = useApp();

  // Local component states
  const [newCatName, setNewCatName] = useState("");
  const [newCatDes, setNewCatDes] = useState("");
  const [newPicture, setNewPicture] = useState(null);
  const [updatedPicture, setUpdatedPicture] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editingCatId, setEditingCatId] = useState(null);
  const [updatedCatName, setUpdatedCatName] = useState("");
  const [updatedCatDes, setUpdatedCatDes] = useState("");
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [filters, setFilters] = useState({
    status: "",
    search: "",
    page: 1,
  });

  // Every change reloads the page the admin is on, with the same filters.
  const reload = (next = filters) => loadCategories(next);

  // Load this page's list on open: the shared list may hold the store's
  // categories (no status or deleted ones) or the product form's full list.
  useEffect(() => {
    reload();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newCatName.trim() || saving) return;
    setSaving(true);
    const created = await createCategory(newCatName.trim(), newCatDes.trim(), newPicture);
    setSaving(false);
    if (created) {
      setNewCatName("");
      setNewCatDes("");
      setNewPicture(null);
      // The newest category is listed first, so show page 1.
      const next = { ...filters, page: 1 };
      setFilters(next);
      await reload(next);
    }
  };

  const handleStartRename = (catId, name, description, image) => {
    setUpdatedPicture(image ? { url: image } : null);
    setEditingCatId(catId);
    setUpdatedCatDes(description ?? "");
    setUpdatedCatName(name);
  };

  const handleSaveRename = async (e) => {
    e.preventDefault();
    if (!updatedCatName.trim() || !editingCatId || saving) return;
    setSaving(true);
    const saved = await updateCategory(
      editingCatId,
      updatedCatName.trim(),
      updatedCatDes.trim(),
      updatedPicture,
    );
    setSaving(false);
    // Keep the editor open with the typed text if the save failed.
    if (saved) {
      setEditingCatId(null);
      await reload();
    }
  };
  const handleToggleStatus = async (catId, isEnabled) => {
    if (await toggleCategoryDisabled(catId, isEnabled)) {
      await reload();
    }
  };
  const handleConfirmDelete = async (catId) => {
    try {
      const response = await getCategoryById(catId);
      const { productCount: count, name } = response.data.data;
      // Always confirm: deleting hides the category and its products.
      setDeleteCandidate({ name, count, catId });
    } catch (error) {
      console.error(error);
    }
  };
  const handleExecuteDelete = async () => {
    if (deleteCandidate) {
      const { catId } = deleteCandidate;
      setDeleteCandidate(null);
      if (await deleteCategory(catId)) {
        await reload();
      }
    }
  };
  const handleRestoreCategory = async (catId) => {
    if (catId > 0 && (await restoreCategory(catId))) {
      await reload();
    }
  };
  const filterConfig = [
    {
      name: "search",
      label: "Name or description",
      type: "text",
      placeholder: "Search name or description...",
      width: "lg:col-span-2",
    },
    {
      name: "status",
      label: "Status",
      type: "select",
      options: [
        { label: "Active", value: "active" },
        { label: "Inactive", value: "inactive" },
      ],
      width: "sm",
    },
  ];
  const handlePageChange = async (page) => {
    const next = { ...filters, page };
    setFilters(next);
    await reload(next);
  };
  const handleFilterChange = (name, value) => {
    setFilters((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleApplyFilters = () => {
    const next = { ...filters, page: 1 };
    setFilters(next);
    reload(next);
  };
  const handleClearFilters = () => {
    const cleared = { status: "", search: "", page: 1 };
    setFilters(cleared);
    reload(cleared);
  };
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100">
            Product categories
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Group your products. Changes show in the store straight away.
          </p>
        </div>
      </div>
    
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Creator Control Form */}
          <Add
        handleCreate={handleCreate}
        setNewCatName={setNewCatName}
        setNewCatDes={setNewCatDes}
        newCatName={newCatName}
        newCatDes={newCatDes}
        newPicture={newPicture}
        setNewPicture={setNewPicture}
        saving={saving}
        />
       
        <Listing
          categories={categories}
          handleSaveRename={handleSaveRename}
          updatedCatName={updatedCatName}
          setUpdatedCatName={setUpdatedCatName}
          updatedCatDes={updatedCatDes}
          setUpdatedCatDes={setUpdatedCatDes}
          updatedPicture={updatedPicture}
          setUpdatedPicture={setUpdatedPicture}
          saving={saving}
          setEditingCatId={setEditingCatId}
          toggleCategoryDisabled={handleToggleStatus}
          handleStartRename={handleStartRename}
          handleConfirmDelete={handleConfirmDelete}
          handleExecuteDelete={handleExecuteDelete} 
          editingCatId={editingCatId}        
          handleRestoreCategory={handleRestoreCategory}
          filters={filters}
          filterConfig={filterConfig}
          handleFilterChange={handleFilterChange}
          handleApplyFilters={handleApplyFilters}
          handleClearFilters={handleClearFilters}
          handlePageChange={handlePageChange}
        />
      </div>

      {/* Delete Confirmation Alert Modal */}
      {deleteCandidate && (
        <div className="fixed inset-0 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-55 animate-fade-in">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-6 rounded-2xl max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-red-500 border-b border-stone-100 dark:border-stone-800 pb-3">
              <AlertTriangle className="w-6 h-6 text-red-500" />
              <h4 className="font-serif text-base font-bold text-stone-950 dark:text-white">
                Delete this category?
              </h4>
            </div>

            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              The category{" "}
              <strong className="text-stone-900 dark:text-white">
                "{deleteCandidate.name}"
              </strong>{" "}
              will be hidden from the store
              {deleteCandidate.count > 0 ? (
                <>
                  , along with its{" "}
                  <strong className="text-red-500 font-extrabold">
                    {deleteCandidate.count}{" "}
                    {deleteCandidate.count === 1 ? "product" : "products"}
                  </strong>
                </>
              ) : null}
              . You can still edit those products, and you can restore the
              category at any time.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteCandidate(null)}
                className="px-4 py-2 border border-stone-200 dark:border-stone-800 rounded-xl text-stone-600 dark:text-stone-300 text-xs font-bold hover:bg-stone-50 dark:hover:bg-stone-950"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteDelete}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition-all"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};;
