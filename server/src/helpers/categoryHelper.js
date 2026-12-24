const { buildMediaUrl } = require("./urlHelper.js");

const formatCategoryResponse = (categories) => {
    if (categories.map !== undefined) {
      return categories.map((category) => ({
        id: category.id,
        name: category.name,
        description: category.description,
        image: buildMediaUrl(category.image),
       ...(category?.deletedAt && {
             deletedAt: category.deletedAt,
        }), 
        slug: category.slug,
        ...((category.isEnabled == true || category.isEnabled ==  false)  && {
            status: category.isEnabled,
        }),        
        productCount: category._count.products      }));
    } else {
      return {
        id: categories.id,
        name: categories.name,
        description: categories.description,
        image: buildMediaUrl(categories.image),
        slug: categories.slug,
        ...(categories?.deletedAt && {
             deletedAt: categories.deletedAt,
        }),
        ...((categories.isEnabled == true || categories.isEnabled ==  false) && {
            status: categories.isEnabled,
        }),    
        productCount: categories._count.products,
      };
    }
};

module.exports = {
  formatCategoryResponse,
};