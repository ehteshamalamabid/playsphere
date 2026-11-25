import { Prisma } from '@prisma/client';
import { HttpError } from '../../utils/httpError.js';

function isUniqueStationNumberError(error) {
  const target = error.meta?.target;
  return (
    error.code === 'P2002' &&
    (Array.isArray(target)
      ? target.includes('stationNumber')
      : String(target).includes('stationNumber'))
  );
}

function isForeignKeyError(error) {
  return error.code === 'P2003';
}

export function createStationService(prisma) {
  async function getActiveCategory(categoryId) {
    const category = await prisma.stationCategory.findUnique({
      where: { id: categoryId },
      select: { id: true, isActive: true },
    });
    if (!category) throw new HttpError(404, 'Station category not found');
    if (!category.isActive) {
      throw new HttpError(409, 'Stations cannot be assigned to an inactive category');
    }
    return category;
  }

  async function getStationOrThrow(stationId) {
    const station = await prisma.station.findUnique({ where: { id: stationId } });
    if (!station) throw new HttpError(404, 'Station not found');
    return station;
  }

  async function ensureNoActiveSession(stationId) {
    const activeSession = await prisma.gamingSession.findFirst({
      where: { stationId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (activeSession) {
      throw new HttpError(409, 'A station with an active session cannot change status');
    }
  }

  return {
    async createStation({ stationNumber, categoryId, hourlyRateOverride }) {
      await getActiveCategory(categoryId);
      try {
        return await prisma.station.create({
          data: {
            stationNumber,
            categoryId,
            ...(hourlyRateOverride === undefined
              ? {}
              : {
                  hourlyRateOverride:
                    hourlyRateOverride === null
                      ? null
                      : new Prisma.Decimal(hourlyRateOverride),
                }),
          },
          include: { category: true },
        });
      } catch (error) {
        if (isUniqueStationNumberError(error)) {
          throw new HttpError(409, 'A station with this station number already exists');
        }
        if (isForeignKeyError(error)) {
          throw new HttpError(404, 'Station category not found');
        }
        throw error;
      }
    },

    async getStations(filters) {
      return prisma.station.findMany({
        where: filters,
        include: { category: true },
        orderBy: { stationNumber: 'asc' },
      });
    },

    async getStation(stationId) {
      const station = await prisma.station.findUnique({
        where: { id: stationId },
        include: { category: true },
      });
      if (!station) throw new HttpError(404, 'Station not found');
      return station;
    },

    async updateStation(stationId, changes) {
      await getStationOrThrow(stationId);
      if (changes.categoryId !== undefined) {
        await getActiveCategory(changes.categoryId);
      }
      const data = { ...changes };
      if (data.hourlyRateOverride !== undefined && data.hourlyRateOverride !== null) {
        data.hourlyRateOverride = new Prisma.Decimal(data.hourlyRateOverride);
      }
      try {
        return await prisma.station.update({
          where: { id: stationId },
          data,
          include: { category: true },
        });
      } catch (error) {
        if (isUniqueStationNumberError(error)) {
          throw new HttpError(409, 'A station with this station number already exists');
        }
        if (isForeignKeyError(error)) {
          throw new HttpError(404, 'Station category not found');
        }
        throw error;
      }
    },

    async setStationStatus(stationId, status) {
      await getStationOrThrow(stationId);
      if (status === 'IN_USE') {
        throw new HttpError(409, 'IN_USE is managed by the gaming session workflow');
      }
      await ensureNoActiveSession(stationId);
      return prisma.station.update({
        where: { id: stationId },
        data: {
          status,
          deactivatedAt: status === 'INACTIVE' ? new Date() : null,
        },
        include: { category: true },
      });
    },
  };
}
