import { Prisma } from '@prisma/client';
import { HttpError } from '../../utils/httpError.js';

export function createStationCategoryService(prisma) {
  async function getCategoryOrThrow(categoryId) {
    const category = await prisma.stationCategory.findUnique({
      where: { id: categoryId },
    });
    if (!category) throw new HttpError(404, 'Station category not found');
    return category;
  }

  return {
    async createCategory({ name, baseHourlyRate }) {
      return prisma.stationCategory.create({
        data: {
          name,
          baseHourlyRate: new Prisma.Decimal(baseHourlyRate),
        },
      });
    },

    async getCategories(filters) {
      return prisma.stationCategory.findMany({
        where: filters,
        orderBy: { name: 'asc' },
      });
    },

    async getCategory(categoryId) {
      return getCategoryOrThrow(categoryId);
    },

    async updateCategory(categoryId, changes) {
      await getCategoryOrThrow(categoryId);
      const data = { ...changes };
      if (data.baseHourlyRate !== undefined) {
        data.baseHourlyRate = new Prisma.Decimal(data.baseHourlyRate);
      }
      return prisma.stationCategory.update({
        where: { id: categoryId },
        data,
      });
    },

    async setCategoryActive(categoryId, isActive) {
      await getCategoryOrThrow(categoryId);
      return prisma.stationCategory.update({
        where: { id: categoryId },
        data: { isActive },
      });
    },
  };
}
