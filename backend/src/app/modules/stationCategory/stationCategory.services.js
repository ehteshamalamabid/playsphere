import { Prisma } from '@prisma/client';
import { HttpError } from '../../utils/httpError.js';
import { isVercelBlobUrl } from './stationCategory.images.js';

function presentCategory(category) {
  if (!category) return category;
  const updatedAt = category.updatedAt instanceof Date
    ? category.updatedAt.getTime()
    : Date.parse(category.updatedAt);
  return {
    id: category.id,
    name: category.name,
    description: category.description ?? null,
    baseHourlyRate: category.baseHourlyRate,
    isActive: category.isActive,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
    imageUrl: category.imageName
      ? isVercelBlobUrl(category.imageName)
        ? category.imageName
        : `/api/categories/${encodeURIComponent(category.id)}/image?v=${updatedAt}`
      : null,
  };
}

export function createStationCategoryService(prisma) {
  async function getCategoryOrThrow(categoryId) {
    const category = await prisma.stationCategory.findUnique({
      where: { id: categoryId },
    });
    if (!category) throw new HttpError(404, 'Station category not found');
    return category;
  }

  async function lockCategory(transaction, categoryId) {
    const rows = await transaction.$queryRaw`
      SELECT "id"
      FROM "StationCategory"
      WHERE "id" = ${categoryId}
      FOR UPDATE
    `;
    if (!rows.length) throw new HttpError(404, 'Station category not found');
  }

  return {
    async createCategory({ name, description, baseHourlyRate }) {
      const category = await prisma.stationCategory.create({
        data: {
          name,
          description,
          baseHourlyRate: new Prisma.Decimal(baseHourlyRate),
        },
      });
      return presentCategory(category);
    },

    async getCategories(filters) {
      const categories = await prisma.stationCategory.findMany({
        where: filters,
        orderBy: { name: 'asc' },
      });
      return categories.map(presentCategory);
    },

    async getCategory(categoryId) {
      return presentCategory(await getCategoryOrThrow(categoryId));
    },

    async updateCategory(categoryId, changes) {
      await getCategoryOrThrow(categoryId);
      const data = { ...changes };
      if (data.baseHourlyRate !== undefined) {
        data.baseHourlyRate = new Prisma.Decimal(data.baseHourlyRate);
      }
      const category = await prisma.stationCategory.update({
        where: { id: categoryId },
        data,
      });
      return presentCategory(category);
    },

    async setCategoryActive(categoryId, isActive) {
      await getCategoryOrThrow(categoryId);
      const category = await prisma.stationCategory.update({
        where: { id: categoryId },
        data: { isActive },
      });
      return presentCategory(category);
    },

    async getCategoryImageName(categoryId) {
      const category = await getCategoryOrThrow(categoryId);
      if (!category.imageName) throw new HttpError(404, 'Category image not found');
      return category.imageName;
    },

    async getPublicCategoryImageName(categoryId) {
      const category = await prisma.stationCategory.findFirst({
        where: { id: categoryId, isActive: true },
        select: { imageName: true },
      });
      if (!category?.imageName) throw new HttpError(404, 'Category image not found');
      return category.imageName;
    },

    async setCategoryImage(categoryId, imageName) {
      if (typeof imageName !== 'string' || imageName.length > 255) {
        throw new HttpError(400, 'Category image URL is invalid');
      }
      return prisma.$transaction(async (transaction) => {
        await lockCategory(transaction, categoryId);
        const existing = await transaction.stationCategory.findUnique({
          where: { id: categoryId },
        });
        const previousImageName = existing.imageName;
        const category = await transaction.stationCategory.update({
          where: { id: categoryId },
          data: { imageName },
        });
        return {
          category: presentCategory(category),
          previousImageName,
        };
      });
    },

    async clearCategoryImage(categoryId) {
      return prisma.$transaction(async (transaction) => {
        await lockCategory(transaction, categoryId);
        const existing = await transaction.stationCategory.findUnique({
          where: { id: categoryId },
        });
        if (!existing) throw new HttpError(404, 'Station category not found');
        if (!existing.imageName) {
          return { category: presentCategory(existing), previousImageName: null };
        }
        const previousImageName = existing.imageName;
        const category = await transaction.stationCategory.update({
          where: { id: categoryId },
          data: { imageName: null },
        });
        return {
          category: presentCategory(category),
          previousImageName,
        };
      });
    },
  };
}
