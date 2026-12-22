const bare = (name) => name.toLowerCase().replace(/\.[a-z0-9]+$/, "").trim();
const squash = (name) => bare(name).replace(/[\s_-]+/g, "-");

/**
 * Which photo belongs to which product: by the file names in the sheet, or
 * because the file is named after the product or its SKU, such as
 * "Cotton kurta.jpg", "cotton-kurta-2.jpg" or "KURTA-RED (1).jpg".
 */
export const matchPhotos = (products, photos) => {
  const matched = new Map(); // product key -> files
  const used = new Set();
  const missing = [];
  const give = (product, photo) => {
    if (!matched.has(product.key)) matched.set(product.key, []);
    if (!matched.get(product.key).includes(photo)) matched.get(product.key).push(photo);
    used.add(photo);
  };
  for (const product of products) {
    for (const name of product.photos) {
      const photo = photos.find((p) => p.name.toLowerCase() === name.toLowerCase()) ?? photos.find((p) => bare(p.name) === bare(name));
      if (photo) give(product, photo);
      else missing.push({ product: product.name, name });
    }
  }
  const owners = new Map();
  for (const product of products) for (const name of [product.name, ...product.skus]) if (name) owners.set(squash(`${name}.x`), product);
  for (const photo of [...photos].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
    if (used.has(photo)) continue;
    const name = squash(photo.name);
    const owner = owners.get(name) ?? owners.get(name.replace(/-?\(?\d{1,2}\)?$/, ""));
    if (owner) give(owner, photo);
  }
  return { matched, missing, unused: photos.filter((p) => !used.has(p)) };
};
