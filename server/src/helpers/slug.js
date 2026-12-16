// "Home & Living" -> "home-living". Letters of any language are kept, so a
// Hindi name works too. A name with only numbers gets a prefix: "/product/55"
// must always mean product number 55.
const slugify = (text) => {
  const slug = String(text ?? "")
    .toLowerCase()
    .trim()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return /^\d+$/.test(slug) ? `item-${slug}` : slug;
};

module.exports = { slugify };
