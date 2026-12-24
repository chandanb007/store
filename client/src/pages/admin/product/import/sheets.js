import * as productService from "../../../../services/productService.js";
import { downloadXlsx } from "./sheetFile.js";

// Option names get their own column: Size, Color and any others in use.
const columnsFor = (options) => [
  { title: "Product name", width: 28 },
  { title: "Category", width: 20 },
  { title: "Description", width: 40 },
  ...options.map((name) => ({ title: ["size", "color"].includes(name.toLowerCase()) ? name : `Option: ${name}`, width: 12 })),
  { title: "Price", width: 10, number: true },
  { title: "Sale price", width: 11, number: true },
  { title: "Stock", width: 9, number: true },
  { title: "SKU", width: 24 },
  { title: "Material", width: 14 },
  { title: "Style", width: 14 },
  { title: "HSN code", width: 12 },
  { title: "GST rate", width: 10, number: true },
  { title: "Photos", width: 26 },
  { title: "Show in store", width: 14 },
];

const EXAMPLE = [
  ["Steel water bottle", "Water Bottles", "Keeps water cold all day.", "", "", 799, 599, 40, "", "Steel", "", "", "", "bottle.jpg", "Yes"],
  ["Cotton kurta", "Women", "Soft, everyday cotton.", "S", "Red", 1299, "", 10, "", "Cotton", "", "", "", "kurta-1.jpg, kurta-2.jpg", "Yes"],
  ["Cotton kurta", "", "", "M", "Red", 1299, "", 8, "", "", "", "", "", "", ""],
  ["Cotton kurta", "", "", "M", "Blue", 1399, 1199, 5, "", "", "", "", "", "", ""],
];
const HELP = [
  ["Product name", "Needed for a new product. Use the same name on every line of one product."],
  ["Category", "Needed for a new product, on its first line. A new category is created if you don't have it yet."],
  ["Description", "Optional."],
  ["Size, Color", "Only if the product comes in sizes or colours: one line for each combination. For anything else, add a column named like \"Option: Weight\"."],
  ["Price", "Needed for a new product. Whole rupees."],
  ["Sale price", "Optional. Type \"none\" to end a sale."],
  ["Stock", "Needed for a new product. 0 if you have none."],
  ["SKU", "Your own product code. Leave it empty and one is made for you."],
  ["Material, Style", "Optional."],
  ["HSN code, GST rate", "Only if you charge GST. The rate is a number, such as 18. Leave them empty to use the category's."],
  ["Photos", "The file names of its photos, separated by commas. Choose the photos together with the sheet."],
  ["Show in store", "Yes or No. Empty means Yes for a new product."],
  ["To change products", "Download your products, change the cells you want and import the sheet. Empty cells change nothing, and nothing is ever deleted."],
];
const help = [
  { name: "Example", columns: columnsFor(["Size", "Color"]), rows: EXAMPLE },
  { name: "Help", columns: [{ title: "Column", width: 22 }, { title: "What to fill in", width: 90, wrap: true }], rows: HELP },
];

export const downloadBlank = () =>
  downloadXlsx("new-products.xlsx", [{ name: "Products", columns: columnsFor(["Size", "Color"]), rows: [] }, ...help]);

/** Every product in the store that isn't deleted, one line for each option. */
export const downloadProducts = async () => {
  const products = [];
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    const { data } = await productService.getProducts({ page, pageSize: 100, sort: "oldest" });
    products.push(...data.data.products);
    pages = data.data.pagination.totalPages;
  }
  const valuesOf = (variant) => new Map(variant.variantValues.map(({ value }) => [value.variantType.name, value.value]));
  const options = [...new Set(["Size", "Color", ...products.flatMap((p) => p.variants.flatMap((v) => [...valuesOf(v).keys()]))])];
  const rows = products.flatMap((p) => p.variants.map((v, i) => [
    p.title, i ? "" : p.category?.name ?? "", i ? "" : p.description, ...options.map((name) => valuesOf(v).get(name) ?? ""),
    v.price, v.discountedPrice ?? "", v.qty, v.sku, v.material ?? "", v.style ?? "", i ? "" : p.hsnCode ?? "", i ? "" : p.gstRate ?? "", "", i ? "" : p.isEnabled ? "Yes" : "No", v.qty,
  ]));
  // Lets the import tell a changed stock number from one that was sold down in the meantime.
  const columns = [...columnsFor(options), { title: "Stock at download (don't change)", width: 30, number: true }];
  downloadXlsx(`my-products-${new Date().toLocaleDateString("en-CA")}.xlsx`, [{ name: "Products", columns, rows }, ...help]);
};
