import { HttpError } from '../../utils/httpError.js';
import { contactNumberSearchTerms } from '../../lib/contactNumber.js';

function contactDigitsSearchTerms(digits) {
  return contactNumberSearchTerms(digits);
}

function guestSearchWhere({ value, digits }) {
  return {
    OR: [
      { guestName: { contains: value, mode: 'insensitive' } },
      ...contactDigitsSearchTerms(digits).map((term) => ({
        guestContactNormalized: { contains: term },
      })),
    ],
  };
}

function guestIdentityKey(record) {
  const normalizedName = record.guestName.trim().toLocaleLowerCase();
  const digits = record.guestContactNormalized;
  return digits
    ? `${normalizedName}:${digits}`
    : `${normalizedName}:${record.kind}:${record.id}`;
}

export function createCustomerLookupService(prisma) {
  return {
    async search({ value, digits, type }, actor) {
      if (!['OWNER', 'EMPLOYEE'].includes(actor?.role)) {
        throw new HttpError(403, 'You are not authorized');
      }

      const results = [];
      if (type !== 'guest') {
        const users = await prisma.user.findMany({
          where: {
            role: 'CUSTOMER',
            OR: [
              { email: { contains: value, mode: 'insensitive' } },
              ...contactDigitsSearchTerms(digits).map((term) => ({
                contactNumber: { contains: term },
              })),
            ],
          },
          select: {
            id: true,
            name: true,
            email: true,
            contactNumber: true,
            status: true,
          },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: 10,
        });
        const customerIds = users
          .filter((user) => user.status === 'ACTIVE')
          .map((user) => user.id);
        const [eligibleReservations, sessions] = customerIds.length
          ? await Promise.all([
              prisma.reservation.findMany({
                where: {
                  customerId: { in: customerIds },
                  status: 'CONFIRMED',
                  endAt: { gt: new Date() },
                  session: { is: null },
                },
                select: {
                  id: true,
                  customerId: true,
                  stationId: true,
                  startAt: true,
                  endAt: true,
                  status: true,
                  estimatedCost: true,
                  categoryNameSnapshot: true,
                  station: {
                    select: {
                      id: true,
                      stationNumber: true,
                      category: { select: { name: true } },
                    },
                  },
                },
                orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
                take: 100,
              }),
              prisma.gamingSession.findMany({
                where: {
                  customerId: { in: customerIds },
                  status: { in: ['ACTIVE', 'COMPLETED'] },
                },
                select: {
                  id: true,
                  customerId: true,
                  stationId: true,
                  startAt: true,
                  endAt: true,
                  totalCharge: true,
                  status: true,
                  categoryNameSnapshot: true,
                  station: {
                    select: {
                      id: true,
                      stationNumber: true,
                      category: { select: { name: true } },
                    },
                  },
                },
                orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
                take: 100,
              }),
            ])
          : [[], []];

        for (const user of users) {
          results.push({
            type: 'registered',
            ...user,
            contactNumber: user.contactNumber ?? null,
            eligibleReservations: eligibleReservations
              .filter((reservation) => reservation.customerId === user.id)
              .slice(0, 20),
            relevantSessions: sessions
              .filter((session) => session.customerId === user.id)
              .slice(0, 20),
          });
        }
      }

      if (type !== 'registered') {
        const where = guestSearchWhere({ value, digits });
        const [reservations, holds, sessions] = await Promise.all([
          prisma.reservation.findMany({
            where: { ...where, customerId: null },
            select: {
              id: true,
              guestName: true,
              guestContact: true,
              guestContactNormalized: true,
              customerId: true,
              stationId: true,
              startAt: true,
              endAt: true,
              estimatedCost: true,
              categoryNameSnapshot: true,
              status: true,
              createdAt: true,
              session: { select: { id: true } },
              station: {
                select: {
                  id: true,
                  stationNumber: true,
                  category: { select: { name: true } },
                },
              },
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 100,
          }),
          prisma.reservationHold.findMany({
            where: { ...where, customerId: null },
            select: {
              id: true,
              guestName: true,
              guestContact: true,
              guestContactNormalized: true,
              createdAt: true,
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 100,
          }),
          prisma.gamingSession.findMany({
            where: {
              ...where,
              customerId: null,
              status: { in: ['ACTIVE', 'COMPLETED'] },
            },
            select: {
              id: true,
              guestName: true,
              guestContact: true,
              guestContactNormalized: true,
              stationId: true,
              startAt: true,
              endAt: true,
              totalCharge: true,
              status: true,
              categoryNameSnapshot: true,
              station: {
                select: {
                  id: true,
                  stationNumber: true,
                  category: { select: { name: true } },
                },
              },
            },
            orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
            take: 100,
          }),
        ]);
        const guestRecords = [
          ...reservations.map((record) => ({ ...record, kind: 'reservation' })),
          ...holds.map((record) => ({ ...record, kind: 'hold' })),
          ...sessions.map((record) => ({ ...record, kind: 'session' })),
        ];
        const grouped = new Map();
        for (const record of guestRecords) {
          if (!record.guestName?.trim()) continue;
          const key = guestIdentityKey(record);
          const guest = grouped.get(key) || {
            type: 'guest',
            id: key,
            name: record.guestName,
            contactNumber: record.guestContact ?? null,
            contactNumberNormalized: record.guestContactNormalized ?? null,
            reservationIds: [],
            holdIds: [],
            sessionIds: [],
            eligibleReservations: [],
            relevantSessions: [],
          };
          if (record.kind === 'reservation') {
            if (guest.reservationIds.length < 50) guest.reservationIds.push(record.id);
            if (record.status === 'CONFIRMED' && !record.session &&
              record.endAt.getTime() > Date.now() &&
              guest.eligibleReservations.length < 20) {
              guest.eligibleReservations.push(record);
            }
          }
          if (record.kind === 'hold' && guest.holdIds.length < 50) {
            guest.holdIds.push(record.id);
          }
          if (record.kind === 'session') {
            if (guest.sessionIds.length < 50) guest.sessionIds.push(record.id);
            if (guest.relevantSessions.length < 20) {
              guest.relevantSessions.push(record);
            }
          }
          grouped.set(key, guest);
        }
        results.push(...[...grouped.values()].slice(0, 10));
      }

      return results.slice(0, 20);
    },
  };
}
