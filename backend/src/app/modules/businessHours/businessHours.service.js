export function createBusinessHoursService(prisma) {
  return {
    async get() {
      return prisma.businessHours.findUnique({ where: { id: 'cafe' } });
    },
    async save(input) {
      return prisma.businessHours.upsert({
        where: { id: 'cafe' },
        create: { id: 'cafe', ...input },
        update: input,
      });
    },
  };
}
