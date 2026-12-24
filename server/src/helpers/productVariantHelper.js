const formatVariantAttributes = (variantValues) => {
  return variantValues
    .map(
      (variant) => `${variant.value.variantType.name}: ${variant.value.value}`,
    )
    .join(" | ");
};

/** Stock per product, of the variants matching `where`. */
const productStockSummary = (prisma, where) =>
  prisma.productVariant.groupBy({ by: ["productId"], where, _sum: { qty: true } });

/** Lowest and highest prices per product, of the variants matching `where`. */
const productPriceSummary = (prisma, where) =>
  prisma.productVariant.groupBy({
    by: ["productId"],
    where,
    _min: { price: true, discountedPrice: true },
    _max: { price: true, discountedPrice: true },
  });

module.exports = {
  formatVariantAttributes,
  productStockSummary,
  productPriceSummary,
};
