import { newKey, newOption, newRow } from "./options.js";

const savedImage = (pm) => ({ key: newKey(), mediaId: pm.id, url: pm.media.url, name: pm.media.altText ?? "" });

/** The GST rates a product can have. Kept the same as in server/src/helpers/gst.js. */
export const GST_RATES = [0, 0.25, 1.5, 3, 5, 12, 18, 28, 40];

export const emptyForm = () => ({
  title: "", description: "", categoryId: "", isEnabled: true, images: [], cover: null, options: [], rows: [newRow()], hsnCode: "", gstRate: "",
});

/** The form for a saved product. A copy leaves out what must be its own: photos, SKUs and stock. */
export const formFrom = (product, copy = false) => {
  const options = [];
  const rows = product.variants.map((variant) => {
    const values = {};
    for (const { value } of variant.variantValues) {
      let option = options.find((o) => o.name === value.variantType.name);
      if (!option) options.push((option = newOption(value.variantType.name)));
      if (!option.values.includes(value.value)) option.values.push(value.value);
      values[option.id] = value.value;
    }
    return newRow({
      values,
      price: String(variant.price),
      salePrice: variant.discountedPrice == null ? "" : String(variant.discountedPrice),
      material: variant.material ?? "",
      style: variant.style ?? "",
      ...(!copy && {
        id: variant.id, sku: variant.sku, qty: String(variant.qty), qtyWas: variant.qty, images: variant.productMedia.map(savedImage),
      }),
    });
  });
  const images = copy ? [] : product.productMedia.map(savedImage);
  const primary = product.productMedia.find((pm) => pm.isPrimary);
  return {
    title: copy ? `${product.title} (copy)` : product.title,
    description: product.description ?? "",
    categoryId: String(product.categoryId ?? ""),
    isEnabled: copy ? true : product.isEnabled,
    images,
    cover: (images.find((i) => i.mediaId === primary?.id) ?? images[0])?.key ?? null,
    hsnCode: product.hsnCode ?? "",
    gstRate: product.gstRate == null ? "" : String(product.gstRate),
    options,
    rows: rows.length ? rows : [newRow()],
  };
};

const whole = (text) => /^\d+$/.test(String(text).trim());

/** What needs fixing: { title: "...", "price-k3": "..." }. Keys are the ids of the fields. */
export const findErrors = (form) => {
  const errors = {};
  if (form.title.trim().length < 2) errors.title = "Enter the product's name.";
  if (!form.categoryId) errors.category = "Choose a category.";
  if (form.hsnCode.trim() && !/^(\d{4}|\d{6}|\d{8})$/.test(form.hsnCode.trim())) errors.hsnCode = "An HSN code has 4, 6 or 8 digits.";
  for (const option of form.options) {
    if (option.values.length && !option.name.trim()) errors[`option-${option.id}`] = "Name this option, for example Size.";
    if (!option.values.length) errors[`option-${option.id}`] = "Add at least one value, or remove this option.";
    if (form.options.some((o) => o !== option && o.name.trim() && o.name.trim().toLowerCase() === option.name.trim().toLowerCase())) {
      errors[`option-${option.id}`] = "You already have an option with this name.";
    }
  }
  for (const row of form.rows) {
    if (!whole(row.price) || Number(row.price) < 1) errors[`price-${row.key}`] = "Enter a price in whole rupees.";
    if (String(row.salePrice).trim() && (!whole(row.salePrice) || Number(row.salePrice) < 1)) errors[`salePrice-${row.key}`] = "Whole rupees only.";
    else if (String(row.salePrice).trim() && Number(row.salePrice) > Number(row.price)) errors[`salePrice-${row.key}`] = "Must not be above the price.";
    if (!whole(row.qty)) errors[`qty-${row.key}`] = "Enter the stock (0 if none).";
  }
  return errors;
};

/** The request body. `product` is the saved product being edited, if any. */
export const toFormData = (form, product) => {
  const data = new FormData();
  data.append("title", form.title.trim());
  data.append("description", form.description.trim());
  data.append("categoryId", form.categoryId);
  data.append("hsnCode", form.hsnCode.trim());
  data.append("gstRate", form.gstRate);
  data.append("isEnabled", String(form.isEnabled));
  // A new product's first photo becomes the cover.
  const photos = product ? form.images : [...form.images].sort((a, b) => (b.key === form.cover) - (a.key === form.cover));
  const added = photos.filter((image) => image.file);
  added.forEach((image) => data.append("primaryImages", image.file, image.name));
  form.rows.forEach((row, index) =>
    row.images.filter((image) => image.file).forEach((image) => data.append(`variantImages_${index}`, image.file, image.name)));
  data.append("variants", JSON.stringify(form.rows.map((row) => ({
    id: row.id, sku: row.sku.trim(), price: Number(row.price), discountedPrice: String(row.salePrice).trim() || null,
    qty: Number(row.qty), qtyWas: row.qtyWas, material: row.material, style: row.style,
    attributes: form.options.filter((o) => row.values[o.id]).map((o) => ({ variantType: o.name.trim(), variantValue: row.values[o.id] })),
  }))));
  if (product) {
    const cover = form.images.find((image) => image.key === form.cover);
    const kept = product.variants.filter((v) => form.rows.some((row) => row.id === v.id));
    const keptMedia = new Set([...form.images, ...form.rows.flatMap((row) => row.images)].map((image) => image.mediaId));
    const removedMedia = [product, ...kept].flatMap((owner) => owner.productMedia).map((pm) => pm.id).filter((id) => !keptMedia.has(id));
    data.append("primaryMediaId", cover?.file ? `new:${added.indexOf(cover)}` : String(cover?.mediaId ?? ""));
    data.append("deletedVariantIds", removedRows(form, product).map((v) => v.id).join(","));
    data.append("deletedProductMediaIds", removedMedia.join(","));
  }
  return data;
};

export const removedRows = (form, product) => (product?.variants ?? []).filter((v) => !form.rows.some((row) => row.id === v.id));
export const variantName = (variant) => variant.variantValues.map((v) => v.value.value).join(" / ") || variant.sku;
export const rupees = (value) => `₹${Number(value).toLocaleString("en-IN")}`;
