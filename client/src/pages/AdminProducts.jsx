import React, { useEffect, useState } from 'react';
import { useApp } from '../contexts/AppContext.jsx';
import AddProductTemp from "../pages/admin/product/addProduct.jsx";
const apiUrl = import.meta.env.VITE_API_URL;
import {
  Plus,
  Edit2,
  Trash2,
  X,
  AlertTriangle,
  Sparkles,
  Tag,
  Check,
  CirclePlus,
} from "lucide-react";
import ProductListing from "./admin/product/productListing.jsx";
import Filters from './common/Filters.jsx';
import Pagination from './common/Pagination.jsx';

// Fresh objects every time: sharing one variant object between rows (or
// between form openings) made edits leak from one form into the next.
const newVariant = () => ({
  images: [],
  sku: "",
  price: "",
  discountedPrice: "",
  qty: "",
  material: "",
  style: "",
  attributes: [
    {
      variantType: "",
      variantValue: "",
    },
  ],
});
const newForm = () => ({
  title: "",
  categoryId: "",
  description: "",
  isEnabled: "true",
  images: [],
  variants: [newVariant()],
});
// The form needs every category, not the first page of 5.
const ALL_CATEGORIES = { pageSize: 100 };


export const AdminProducts = () => {
  const {
    products,
    addProduct,
    updateProduct,
    deleteProduct,
    restoreProduct,
    addNotification,
    categories,
    loadCategories,
    loadProducts
  } = useApp();
  // Dialog states
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [formState, setFormState] = useState(newForm);
  const [isSaving, setIsSaving] = useState(false);
  const [newPrimaryImages, setNewPrimaryImages] = useState([]);
  const [deletedProductMediaIds, setDeletedProductMediaIds] = useState([]);
  const [deletedVariantIds, setDeletedVariantIds] = useState([]);
  const [primaryProductMediaId, setPrimaryProductMediaId] = useState(null);
  const [deletedVariantAttributes,setDeletedVariantAttributes] = useState([]);
  const [pagination,setPagination] = useState([]);
  const addVariantRow = () => {
    setFormState((prev) => ({
      ...prev,
      variants: [...prev.variants, newVariant()],
    }));
  };
  // Clears what a previous add/edit left behind, so ids marked for deletion
  // on one product are never sent with another product's save.
  const resetEditTracking = () => {
    setNewPrimaryImages([]);
    setDeletedProductMediaIds([]);
    setDeletedVariantIds([]);
    setDeletedVariantAttributes([]);
    setPrimaryProductMediaId(null);
  };

  const handleOpenAdd = () => {
    resetEditTracking();
    setEditingProduct(null);
    setFormState(newForm());
    setIsAddOpen(true);
    loadCategories(ALL_CATEGORIES);
  };
  const handleOpenEdit = (product) => {
    resetEditTracking();
    loadCategories(ALL_CATEGORIES);
    setEditingProduct(product);
    const variants = product.variants.map((variant) => {
      
      let attributes = variant.variantValues.map((attribute) => {
        return {
          id: attribute.id,
          variantValue: attribute.value.value,
          valueId: attribute.value.id,
          variantType: attribute.value.variantType.name,
        };
      });
      if (attributes.length == 0) {
         attributes = [{
          variantValue: "",
          variantType: "",
        }];
      }
      const variantImages = variant.productMedia.map((media) => ({
        productMediaId: media.id,
        mediaId: media.mediaId,
        isPrimary: media.isPrimary,
        isExisting: true,
        url: media.media.url,
      }));
      return {
        id: variant.id,
        sku: variant.sku,
        price: variant.price,
        discountedPrice: variant.discountedPrice ?? "",
        qty: variant.qty,
        material: variant.material ?? "",
        style: variant.style ?? "",
        attributes: attributes,
        images: variantImages,
      };
    });
    const primaryImages = product.productMedia.map((media) => {
      return {
        productMediaId: media.id,
        mediaId: media.mediaId,
        isPrimary: media.isPrimary,
        isExisting: true,
        url: media.media.url,
      };
    });
    const primaryImage = primaryImages.find((image) => image.isPrimary);
    setPrimaryProductMediaId(primaryImage?.productMediaId ?? null);
    setFormState({
      images: primaryImages,
      title: product.title,
      isEnabled: String(product.isEnabled),
      description: product.description ?? "",
      categoryId: String(product.categoryId ?? ""),
      variants: variants,
    });
  };

  // Waits for the save: the form stays open (with what was typed) when the
  // server rejects it, and the list reloads only after the change is saved.
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      const saved =
        editingProduct == null
          ? await addProduct(formState)
          : await updateProduct(
              editingProduct.id,
              formState,
              deletedProductMediaIds,
              deletedVariantIds,
              primaryProductMediaId,
              deletedVariantAttributes,
            );
      if (saved) {
        setIsAddOpen(false);
        setEditingProduct(null);
        resetEditTracking();
        await loadProducts(filters);
      }
    } finally {
      setIsSaving(false);
    }
  };
  const filterConfig = [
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

    {
        name: "search",
        label: "Product Name/Description",
        type: "text",
        placeholder: "Search product...",
        width: "lg",
    },

    {
        name: "minPrice",
        label: "Min Price",
        type: "number",
        placeholder: "₹ 0",
        width: "sm",
    },

    {
        name: "maxPrice",
        label: "Max Price",
        type: "number",
        placeholder: "₹10,000",
        width: "sm",
    },

    {
        name: "category",
        label: "Category",
        type: "select",
        options: categories?.categories?.map((category) => ({
          value: category.id,
          label: category.name,
        })),
        width: "md",
    },
  ];
  const [filters, setFilters] = useState({
    status: "",
    search: "",
    minPrice: "",
    maxPrice: "",
    category: "",
    page: 1,
  });
  // Load the admin list here: the app may have loaded the store's list
  // (no status or deleted products) before the admin logged in.
  useEffect(() => {
    loadProducts(filters);
    loadCategories(ALL_CATEGORIES);
  }, []);
  const handleFilterChange = (name, value) => {
    setFilters((prev) => ({
        ...prev,
        [name]: value,
    }));
  };
  
  const handleApplyFilters = () => {
    const next = { ...filters, page: 1 };
    setFilters(next);
    loadProducts(next);
  };
  const handleClearFilters = () => {
    const cleared = {
      status: "",
      search: "",
      minPrice: "",
      maxPrice: "",
      category: "",
      page: 1,
    };
    setFilters(cleared);
    loadProducts(cleared);
  };
  // Keep the page in the filters so saving, deleting or restoring reloads
  // the page the admin is on.
  const handlePageChange = async (page) => {
    const next = { ...filters, page };
    setFilters(next);
    loadProducts(next);
  };
  return (
    <div className="space-y-6">
      {/* Title Header bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-stone-100/45 dark:border-stone-800 pb-5 h-fit">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#4B0011] dark:text-stone-100">
            Inventory Catalog
          </h1>
          <p className="text-xs text-stone-500">
            Add products, change prices and keep stock up to date.
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="px-5 py-3 rounded-xl bg-stone-950 dark:bg-gold-500 dark:text-stone-950 hover:bg-stone-800 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-md transition-all active:scale-95"
        >
          <Plus className="w-5 h-5 hover:scale-110 transition-transform" />
          Add product
        </button>
      </div>
      <Filters   
        filters={filterConfig}
        values={filters}
        onChange={handleFilterChange}
        onApply={handleApplyFilters}
        onClear={handleClearFilters}
      >
      </Filters>
      {/* Main product listings table   //}
      // 
    */}
      <ProductListing
        filters={filters}
        loadProducts={loadProducts}
        handleOpenEdit={handleOpenEdit}
        products={products}
        setIsAddOpen={setIsAddOpen}
        deleteProduct={deleteProduct}
        restoreProduct={restoreProduct}
      ></ProductListing>
      {products?.products?.length > 0 ? 
          <Pagination
          currentPage={products?.pagination?.page}
          totalPages={products?.pagination?.totalPages}
          onPageChange={handlePageChange}
          totalItems={products?.pagination?.total}
          pageSize={products?.pagination?.pageSize}        
        />
      : ""}
      
      {/* dialog forms drawer (Add / Edit item) */}
      {(isAddOpen || editingProduct) && (
        <AddProductTemp
          setDeletedVariantIds={setDeletedVariantIds}
          setNewPrimaryImages={setNewPrimaryImages}
          setDeletedProductMediaIds={setDeletedProductMediaIds}
          setEditingProduct={setEditingProduct}
          setIsAddOpen={setIsAddOpen}
          editingProduct={editingProduct}
          handleFormSubmit={handleFormSubmit}
          formState={formState}
          loadCategories={loadCategories}
          categories={categories}
          addVariantRow={addVariantRow}
          setFormState={setFormState}
          setPrimaryProductMediaId={setPrimaryProductMediaId}
          setDeletedVariantAttributes={setDeletedVariantAttributes}
          isSaving={isSaving}
        />
      )}
    </div>
  );
};
