const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError.js");
const { slugify } = require("../helpers/slug.js");
const categoryService = require("./categoryService.js");
const productService = require("./productService.js");
const { readRate, readHsn } = require("./businessService.js");

/*
 * Bulk import. A sheet has one line for each thing sold; lines with the same
 * product name are the options of one product. `planImport` says what a sheet
 * would do and changes nothing; `runImport` makes the same plan again from
 * what is in the store at that moment, then carries it out.
 */
const MAX_LINES = 2000;
const MAX_PRICE = 10000000;
const MAX_QTY = 1000000;

// Column titles, compared without capitals, spaces and signs.
const COLUMNS = {
  name: ["productname", "name", "product", "title", "producttitle", "itemname", "item"],
  category: ["category", "productcategory", "categoryname"],
  description: ["description", "details", "productdescription"],
  price: ["price", "mrp", "sellingprice", "regularprice", "rate"],
  salePrice: ["saleprice", "discountedprice", "discountprice", "offerprice"],
  stock: ["stock", "qty", "quantity", "inventory", "stockquantity"],
  stockWas: ["stockatdownload", "stockatdownloaddontchange"],
  sku: ["sku", "productcode", "code", "itemcode"],
  material: ["material"],
  style: ["style"],
  hsnCode: ["hsncode", "hsn", "hsnsac"],
  gstRate: ["gstrate", "gst", "taxrate", "gstpercent"],
  photos: ["photos", "photo", "images", "image", "pictures"],
  show: ["showinstore", "visible", "status", "active"],
};
const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const lower = (text) => String(text).trim().toLowerCase();

const readColumn = (title, optionNames) => {
  const custom = /^option\s*[:-]\s*(.+)$/i.exec(title);
  if (custom) return { option: optionNames.get(lower(custom[1])) ?? custom[1].trim() };
  const key = plain(title);
  const field = Object.keys(COLUMNS).find((f) => COLUMNS[f].includes(key));
  if (field) return { field };
  const option = optionNames.get(lower(title)) ?? (key === "colour" ? optionNames.get("color") : null);
  return option ? { option } : null;
};

const badSheet = () => new AppError("This sheet couldn't be read. Please choose the file again.", 400);

// The sheet as lines: { line: 2, cells: { name, price, ... }, options: { Size: "S" } }
const readSheet = (input, optionNames) => {
  let grid;
  let numbers;
  try {
    grid = JSON.parse(input?.grid);
    numbers = input.lines ? JSON.parse(input.lines) : null;
  } catch {
    throw badSheet();
  }
  if (!Array.isArray(grid) || grid.some((row) => !Array.isArray(row)) || (numbers !== null && !Array.isArray(numbers))) throw badSheet();
  const cell = (value) => (value === null || value === undefined || typeof value === "object" ? "" : String(value).trim());

  // The titles are normally on the first line, but may come after a heading.
  const start = grid.slice(0, 10).findIndex((row) => {
    const found = row.map((title) => readColumn(cell(title), optionNames)).filter(Boolean);
    return found.length >= 2 && found.some((c) => c.field === "name" || c.field === "sku");
  });
  if (start < 0) {
    throw new AppError('We couldn\'t find the column titles. The first line needs titles such as "Product name", "Price" and "Stock". Start from the blank sheet if you\'re not sure.', 400);
  }
  const ignored = [];
  const used = new Set();
  const columns = grid[start].map((value) => {
    const title = cell(value);
    if (!title) return null;
    const column = readColumn(title, optionNames);
    const id = column && (column.field ?? `option:${lower(column.option)}`);
    if (!column) ignored.push(title);
    else if (used.has(id)) throw new AppError(`The sheet has two columns for "${title}". Remove one of them.`, 400);
    used.add(id);
    return column;
  });

  const lines = [];
  grid.slice(start + 1).forEach((row, index) => {
    const at = start + 1 + index;
    const entry = { line: Number(numbers?.[at]) || at + 1, cells: {}, options: {} };
    columns.forEach((column, i) => {
      const value = cell(row[i]);
      if (!column || !value) return;
      if (column.field) entry.cells[column.field] = value;
      else entry.options[column.option] = value;
    });
    if (Object.keys(entry.cells).length || Object.keys(entry.options).length) lines.push(entry);
  });
  if (lines.length === 0) throw new AppError("The sheet has titles but no products under them.", 400);
  if (lines.length > MAX_LINES) {
    throw new AppError(`This sheet has ${lines.length} lines. Import up to ${MAX_LINES} at a time.`, 400);
  }
  return { lines, ignored, titleLine: start + 1 };
};

// "₹1,299.00" -> 1299. Undefined when it isn't a whole number.
const wholeNumber = (text) => {
  const clean = text.replace(/₹|rs\.?|inr|,|\s/gi, "").replace(/\.0+$/, "");
  return /^\d{1,12}$/.test(clean) ? Number(clean) : undefined;
};
const readShow = (text) => {
  if (/^(yes|y|true|1|show|shown|active|visible)$/i.test(text)) return true;
  if (/^(no|n|false|0|hide|hidden|inactive)$/i.test(text)) return false;
  return undefined;
};

const optionsOf = (variant) => Object.fromEntries(variant.variantValues.map((v) => [v.value.variantType.name, v.value.value]));
const comboKey = (options) => JSON.stringify(Object.entries(options).map(([type, value]) => `${type}:${value}`.toLowerCase()).sort());
const typesKey = (options) => Object.keys(options).map(lower).sort().join();
const comboName = (options) => Object.values(options).join(" / ");
const attributesOf = (options) => Object.entries(options).map(([variantType, variantValue]) => ({ variantType, variantValue }));
const rupees = (value) => (value === null ? "none" : `₹${value.toLocaleString("en-IN")}`);

const loadStore = async () => {
  const [products, categories, types] = await Promise.all([
    prisma.product.findMany({
      select: {
        id: true, title: true, description: true, categoryId: true, isEnabled: true, deletedAt: true, hsnCode: true, gstRate: true,
        variants: {
          where: { deletedAt: null },
          select: {
            id: true, sku: true, price: true, discountedPrice: true, qty: true, material: true, style: true,
            variantValues: { select: { value: { select: { value: true, variantType: { select: { name: true } } } } } },
          },
        },
      },
    }),
    prisma.category.findMany({ select: { id: true, name: true, deletedAt: true } }),
    prisma.variantType.findMany({ select: { name: true } }),
  ]);
  const byName = new Map();
  const bySku = new Map();
  for (const product of products) {
    const taken = byName.get(lower(product.title));
    if (!taken || (taken.deletedAt && !product.deletedAt)) byName.set(lower(product.title), product);
    if (!product.deletedAt) product.variants.forEach((variant) => bySku.set(lower(variant.sku), { product, variant }));
  }
  const optionNames = new Map([["size", "Size"], ["color", "Color"], ...types.map((t) => [lower(t.name), t.name])]);
  return { byName, bySku, optionNames, categories: new Map(categories.map((c) => [lower(c.name), c])), categoryById: new Map(categories.map((c) => [c.id, c])) };
};

// Puts the lines of each product together. A line without a name belongs to
// the product of its SKU, or to the named product right above it. A line with
// only a SKU we don't know belongs to nothing: it may be a typing mistake.
const groupLines = (lines, store) => {
  const groups = new Map();
  let above = null;
  for (const entry of lines) {
    const known = entry.cells.sku && store.bySku.get(lower(entry.cells.sku));
    let name = entry.cells.name;
    if (!name && known) name = known.product.title;
    if (!name && (!entry.cells.sku || Object.keys(entry.options).length)) name = above;
    const key = name ? lower(name) : `line-${entry.line}`;
    if (!groups.has(key)) groups.set(key, { key, name: name ?? "", lines: [] });
    groups.get(key).lines.push(entry);
    if (entry.cells.name) above = name;
    else if (known) above = null;
  }
  return [...groups.values()];
};

const planProduct = (group, store, { categories, seen, sheetSkus }) => {
  const existing = store.byName.get(group.key);
  const errors = [];
  const changes = [];
  const fail = (line, text) => {
    errors.push({ line, text });
    result.action = "error";
  };
  const first = group.lines[0].line;
  const result = {
    key: group.key, name: existing?.title ?? group.name, lines: group.lines.map((l) => l.line), id: null, action: "create",
    errors, changes, newCategory: null, skus: group.lines.map((l) => l.cells.sku).filter(Boolean),
    photos: [...new Set(group.lines.flatMap((l) => (l.cells.photos ?? "").split(/[,;|\n]/)).map((p) => p.trim()).filter(Boolean))],
  };

  if (!group.name) {
    const { sku } = group.lines[0].cells;
    fail(first, sku ? `SKU ${sku} isn't in your store. For a new product, fill in its name too.` : "Enter the product's name.");
    return { result };
  }
  if (group.name.length < 2 || group.name.length > 200) fail(first, "The name must have 2 to 200 characters.");
  if (existing?.deletedAt) {
    fail(first, "A deleted product has this name. Restore it from the Deleted list, or use another name.");
    return { result };
  }
  if (existing) {
    Object.assign(result, {
      id: existing.id, action: "update", skus: [...new Set([...result.skus, ...existing.variants.map((v) => v.sku)])],
    });
  }

  // What is the same for the whole product may be on any of its lines.
  const shared = (field, label) => {
    const filled = group.lines.filter((l) => l.cells[field]);
    const other = filled.find((l) => lower(l.cells[field]) !== lower(filled[0].cells[field]));
    if (other) fail(other.line, `${label} differs from line ${filled[0].line} of the same product.`);
    return filled[0]?.cells[field];
  };
  const categoryText = shared("category", "The category");
  const description = shared("description", "The description");
  const showText = shared("show", '"Show in store"');
  const show = showText === undefined ? undefined : readShow(showText);
  if (showText !== undefined && show === undefined) fail(first, '"Show in store" must be Yes or No.');
  if (description?.length > 5000) fail(first, "The description can have up to 5,000 characters.");

  // Left empty, the saved ones stay.
  const tax = (field, label, readValue) => {
    const text = shared(field, label);
    if (text === undefined) return undefined;
    try {
      return readValue(text);
    } catch (error) {
      fail(first, error.message);
      return undefined;
    }
  };
  const hsnCode = tax("hsnCode", "The HSN code", readHsn);
  const gstRate = tax("gstRate", "The GST rate", (text) => readRate(text.replace(/\s*%$/, "")));

  let categoryId = existing?.categoryId ?? null;
  if (categoryText) {
    const chosen = Number(categories[lower(categoryText)]);
    const category = store.categoryById.get(chosen) ?? store.categories.get(lower(categoryText));
    if (category?.deletedAt) fail(first, `The category "${category.name}" is deleted. Restore it or use another one.`);
    else if (category) categoryId = category.id;
    else if (categoryText.length < 3 || categoryText.length > 200 || !slugify(categoryText)) fail(first, `"${categoryText}" can't be a category name. Use 3 to 200 characters.`);
    else {
      result.newCategory = categoryText;
      categoryId = null;
    }
  } else if (!existing) {
    fail(first, "Enter a category.");
  }

  const variants = [];
  const taken = new Map(); // combination or variant -> line
  let typesWanted = existing?.variants.length ? typesKey(optionsOf(existing.variants[0])) : null;
  for (const { line, cells, options } of group.lines) {
    const number = (field, label, max, min) => {
      if (cells[field] === undefined) return undefined;
      const value = wholeNumber(cells[field]);
      if (value === undefined || value < min || value > max) {
        fail(line, `${label} "${cells[field]}" must be a whole number${min ? " above 0" : ""}, up to ${max.toLocaleString("en-IN")}.`);
        return NaN; // already reported
      }
      return value;
    };
    const price = number("price", "Price", MAX_PRICE, 1);
    const qty = number("stock", "Stock", MAX_QTY, 0);
    const salePrice = /^(none|no|nil|remove|-|0)$/i.test(cells.salePrice ?? "") ? null : number("salePrice", "Sale price", MAX_PRICE, 1);
    if (cells.sku?.length > 100) fail(line, "The SKU can have up to 100 characters.");
    if (cells.sku) {
      const other = sheetSkus.get(lower(cells.sku));
      if (other !== line) fail(line, `SKU ${cells.sku} is also on line ${other}.`);
    }

    // Which of the product's options is this?
    const owner = cells.sku && store.bySku.get(lower(cells.sku));
    if (owner && owner.product.id !== existing?.id) {
      fail(line, `SKU ${cells.sku} already belongs to "${owner.product.title}".`);
      continue;
    }
    const hasOptions = Object.keys(options).length > 0;
    let variant = owner?.variant;
    if (variant && hasOptions && comboKey(options) !== comboKey(optionsOf(variant))) {
      fail(line, `SKU ${cells.sku} is ${comboName(optionsOf(variant)) || "a product without options"} in your store. To change that, edit the product.`);
      continue;
    }
    if (!variant && existing) {
      variant = hasOptions || existing.variants.length > 1
        ? existing.variants.find((v) => comboKey(optionsOf(v)) === comboKey(options))
        : existing.variants[0];
      if (!variant && !hasOptions && existing.variants.length) {
        fail(line, `This product has ${existing.variants.length} options. Fill in the SKU, or ${typesWanted.split(",").join(" and ")}, to say which one.`);
        continue;
      }
    }
    const identity = variant ? `v${variant.id}` : comboKey(options);
    if (taken.has(identity)) {
      fail(line, hasOptions ? `${comboName(options)} is also on line ${taken.get(identity)}.` : `This product is also on line ${taken.get(identity)}. Fill in a size or colour to tell them apart.`);
      continue;
    }
    taken.set(identity, line);

    if (!variant) {
      typesWanted ??= typesKey(options);
      if (typesKey(options) !== typesWanted) {
        fail(line, typesWanted ? `Fill in ${typesWanted.split(",").join(" and ")}, like the other options of this product.` : "This product is sold without sizes or colours so far. Open it in the product form to add them.");
        continue;
      }
      if (price === undefined) fail(line, "Enter a price.");
      if (qty === undefined) fail(line, "Enter the stock (0 if none).");
      if (salePrice > price) fail(line, "The sale price must not be above the price.");
      variants.push({ sku: cells.sku ?? "", price, discountedPrice: salePrice ?? null, qty, material: cells.material, style: cells.style, attributes: attributesOf(options) });
      if (existing) changes.push(`New option ${comboName(options)}: ${rupees(price ?? 0)}, stock ${qty ?? 0}`);
      continue;
    }

    // A change to something already on sale: empty cells stay as they are.
    const next = {
      sku: cells.sku ?? variant.sku,
      price: price ?? variant.price,
      discountedPrice: salePrice === undefined ? variant.discountedPrice : salePrice,
      material: cells.material ?? variant.material,
      style: cells.style ?? variant.style,
    };
    if (next.discountedPrice !== null && next.discountedPrice > next.price) fail(line, `The sale price (${rupees(next.discountedPrice)}) must not be above the price (${rupees(next.price)}).`);
    // Counted from the stock the admin was looking at, so what was sold since stays sold.
    const was = number("stockWas", "Stock at download", MAX_QTY, 0);
    const base = was ?? (Number.isInteger(seen[line]) ? seen[line] : variant.qty);
    const newQty = qty === undefined ? variant.qty : Math.max(variant.qty + qty - base, 0);
    const label = existing.variants.length > 1 ? `${comboName(optionsOf(variant)) || variant.sku}: ` : "";
    const differs = [
      next.price !== variant.price && `price ${rupees(variant.price)} → ${rupees(next.price)}`,
      next.discountedPrice !== variant.discountedPrice && `sale price ${rupees(variant.discountedPrice)} → ${rupees(next.discountedPrice)}`,
      newQty !== variant.qty && `stock ${variant.qty} → ${newQty}`,
      next.sku !== variant.sku && `SKU ${variant.sku} → ${next.sku}`,
      next.material !== variant.material && `material ${next.material}`,
      next.style !== variant.style && `style ${next.style}`,
    ].filter(Boolean);
    (result.seen ??= {})[line] = variant.qty;
    if (differs.length === 0) continue;
    changes.push(label + differs.join(", "));
    variants.push({ id: variant.id, ...next, qty: newQty, qtyWas: variant.qty, attributes: attributesOf(optionsOf(variant)) });
  }
  if ((existing?.variants.length ?? 0) + variants.filter((v) => !v.id).length > 100) fail(first, "A product can have up to 100 options.");

  if (existing) {
    if (result.newCategory || categoryId !== existing.categoryId) changes.unshift(`category → ${result.newCategory ?? store.categoryById.get(categoryId).name}`);
    if (description && description !== existing.description) changes.unshift("new description");
    if (show !== undefined && show !== existing.isEnabled) changes.unshift(show ? "shown in store" : "hidden from store");
    if (hsnCode !== undefined && hsnCode !== existing.hsnCode) changes.unshift(`HSN code ${hsnCode}`);
    if (gstRate !== undefined && gstRate !== existing.gstRate) changes.unshift(`GST ${gstRate}%`);
    if (changes.length === 0) result.action = "same";
  } else {
    const paid = variants.map((v) => v.discountedPrice ?? v.price).filter(Boolean);
    Object.assign(result, { options: variants.length, stock: variants.reduce((sum, v) => sum + (v.qty || 0), 0), low: Math.min(...paid), high: Math.max(...paid), category: result.newCategory ?? store.categoryById.get(categoryId)?.name });
  }
  if (errors.length) result.action = "error"; // over "same" and "update" above
  return {
    result,
    body: {
      title: result.name, description: description ?? existing?.description ?? "", categoryId,
      isEnabled: show ?? existing?.isEnabled ?? true, variants, hsnCode, gstRate,
    },
  };
};

const readMap = (text) => {
  try {
    const map = JSON.parse(text || "{}");
    return map && typeof map === "object" ? map : {};
  } catch {
    throw badSheet();
  }
};

const makePlans = async (input) => {
  const store = await loadStore();
  const { lines, ignored, titleLine } = readSheet(input, store.optionNames);
  const sheetSkus = new Map();
  for (const { line, cells } of lines) if (cells.sku && !sheetSkus.has(lower(cells.sku))) sheetSkus.set(lower(cells.sku), line);
  const context = { categories: readMap(input.categories), seen: readMap(input.seen), sheetSkus };
  return { plans: groupLines(lines, store).map((group) => planProduct(group, store, context)), ignored, titleLine };
};

/** What importing the sheet would do. Changes nothing. */
const planImport = async (input) => {
  const { plans, ignored, titleLine } = await makePlans(input);
  return { products: plans.map((p) => p.result), ignored, titleLine };
};

/** Imports the sheet, one product at a time: a problem with one doesn't stop the others. */
const runImport = async (input) => {
  const { plans } = await makePlans(input);
  const made = new Map(); // categories created on the way
  const results = [];
  for (const { result, body } of plans) {
    const done = { key: result.key, name: result.name, lines: result.lines, id: result.id, action: result.action, errors: result.errors };
    results.push(done);
    if (result.action === "error" || result.action === "same") continue;
    try {
      if (result.newCategory) {
        const key = lower(result.newCategory);
        if (!made.has(key)) made.set(key, (await categoryService.createCategory({ name: result.newCategory, isEnabled: true })).id);
        body.categoryId = made.get(key);
      }
      const saved = result.id ? await productService.updateProduct(result.id, body, []) : await productService.createProduct(body, []);
      done.id = saved.id;
    } catch (error) {
      if (!(error instanceof AppError)) console.error("[product import]", error);
      done.action = "error";
      done.errors = [{ line: result.lines[0], text: error instanceof AppError ? error.message : "This product couldn't be saved. Please try it again." }];
    }
  }
  return { products: results };
};

module.exports = { planImport, runImport };
