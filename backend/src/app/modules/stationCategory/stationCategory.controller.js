export function createStationCategoryController(categoryService) {
  return {
    create: async (req, res) => {
      const category = await categoryService.createCategory(req.validatedBody);
      res.status(201).json({ status: 'success', data: { category } });
    },

    list: async (req, res) => {
      const categories = await categoryService.getCategories(req.validatedQuery);
      res.status(200).json({ status: 'success', data: { categories } });
    },

    get: async (req, res) => {
      const category = await categoryService.getCategory(req.params.id);
      res.status(200).json({ status: 'success', data: { category } });
    },

    update: async (req, res) => {
      const category = await categoryService.updateCategory(
        req.params.id,
        req.validatedBody,
      );
      res.status(200).json({ status: 'success', data: { category } });
    },

    setActive: async (req, res) => {
      const category = await categoryService.setCategoryActive(
        req.params.id,
        req.validatedBody.isActive,
      );
      res.status(200).json({ status: 'success', data: { category } });
    },
  };
}
