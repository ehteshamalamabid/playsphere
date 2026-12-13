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

    image: async (req, res, next) => {
      const imageName = await categoryService.getCategoryImageName(req.params.id);
      const imagePath = req.imageStore.getPath(imageName);
      res.sendFile(imagePath, {
        headers: {
          'Cache-Control': 'private, max-age=300',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
        },
      }, (error) => {
        if (error) next(error);
      });
    },

    uploadImage: async (req, res, next) => {
      const contentType = req.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
      const imageName = await req.imageStore.save(req.body, contentType);
      let result;
      try {
        result = await categoryService.setCategoryImage(
          req.params.id,
          imageName,
        );
      } catch (error) {
        try {
          await req.imageStore.remove(imageName);
        } catch (cleanupError) {
          console.error('Unable to clean up an unreferenced station category image:', cleanupError);
        }
        next(error);
        return;
      }
      if (result.previousImageName) {
        try {
          await req.imageStore.remove(result.previousImageName);
        } catch (error) {
          console.error('Unable to remove a replaced station category image:', error);
        }
      }
      res.status(200).json({ status: 'success', data: { category: result.category } });
    },

    removeImage: async (req, res) => {
      const result = await categoryService.clearCategoryImage(req.params.id);
      if (result.previousImageName) {
        try {
          await req.imageStore.remove(result.previousImageName);
        } catch (error) {
          console.error('Unable to remove a cleared station category image:', error);
        }
      }
      res.status(200).json({ status: 'success', data: { category: result.category } });
    },
  };
}
