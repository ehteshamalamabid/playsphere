import { Prisma } from '@prisma/client';
import { HttpError } from '../../utils/httpError.js';
import { isVercelBlobUrl } from '../stationCategory/stationCategory.images.js';

function presentStation(station) {
  if (!station?.category) return station;
  const { imageName, ...category } = station.category;
  const updatedAt = category.updatedAt instanceof Date
    ? category.updatedAt.getTime()
    : Date.parse(category.updatedAt);
  return {
    ...station,
    category: {
      ...category,
      imageUrl: imageName
        ? isVercelBlobUrl(imageName)
          ? imageName
          : `/api/categories/${encodeURIComponent(category.id)}/image?v=${updatedAt}`
        : null,
    },
  };
}

function operationalSelect(includeReservations, now) {
  if (!includeReservations) return { category: true };
  return {
    category: true,
    sessions: {
      where: { status: 'ACTIVE' },
      select: { id: true },
      take: 1,
    },
    reservations: {
      where: {
        status: 'CONFIRMED',
        startAt: { lte: new Date(now.getTime() + 30 * 60 * 1000) },
        endAt: { gt: now },
      },
      select: {
        id: true,
        startAt: true,
        endAt: true,
        customer: { select: { name: true } },
        guestName: true,
      },
      orderBy: { startAt: 'asc' },
      take: 1,
    },
  };
}

function presentOperationalStation(station, includeReservations) {
  const { sessions = [], reservations = [], ...base } = station;
  const reservation = reservations[0] ?? null;
  const operationalStatus = station.status === 'IN_USE' || sessions.length
    ? 'IN_USE'
    : ['MAINTENANCE', 'INACTIVE'].includes(station.status)
      ? station.status
      : reservation
        ? 'RESERVED'
        : station.status;
  return {
    ...presentStation(base),
    operationalStatus,
    ...(includeReservations && reservation
      ? {
          upcomingReservation: {
            id: reservation.id,
            startAt: reservation.startAt,
            endAt: reservation.endAt,
            customerName: reservation.customer?.name ?? reservation.guestName ?? 'Guest',
          },
        }
      : {}),
  };
}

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
        const station = await prisma.station.create({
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
        return presentStation(station);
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

    async getStations(filters, actor) {
      const includeReservations = ['OWNER', 'EMPLOYEE'].includes(actor?.role);
      const now = new Date();
      const stations = await prisma.station.findMany({
        where: filters,
        include: operationalSelect(includeReservations, now),
        orderBy: { stationNumber: 'asc' },
      });
      return stations.map((station) => presentOperationalStation(station, includeReservations));
    },

    async getPublicStations(categoryId) {
      const stations = await prisma.station.findMany({
        where: {
          categoryId,
          status: { in: ['AVAILABLE', 'IN_USE'] },
          category: { isActive: true },
        },
        include: { category: true },
        orderBy: { stationNumber: 'asc' },
      });
      return stations.map(presentStation);
    },

    async getStation(stationId, actor) {
      const includeReservations = ['OWNER', 'EMPLOYEE'].includes(actor?.role);
      const now = new Date();
      const station = await prisma.station.findUnique({
        where: { id: stationId },
        include: operationalSelect(includeReservations, now),
      });
      if (!station) throw new HttpError(404, 'Station not found');
      return presentOperationalStation(station, includeReservations);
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
        const station = await prisma.station.update({
          where: { id: stationId },
          data,
          include: { category: true },
        });
        return presentStation(station);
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
      const station = await prisma.station.update({
        where: { id: stationId },
        data: {
          status,
          deactivatedAt: status === 'INACTIVE' ? new Date() : null,
        },
        include: { category: true },
      });
      return presentStation(station);
    },
  };
}
