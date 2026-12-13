export async function configureIntegrationBusinessHours(prisma) {
  const original = await prisma.businessHours.findUnique({
    where: { id: 'cafe' },
  });
  await prisma.businessHours.upsert({
    where: { id: 'cafe' },
    create: { id: 'cafe', opensAt: '00:00', closesAt: '23:59' },
    update: { opensAt: '00:00', closesAt: '23:59' },
  });

  return async function restore() {
    if (original) {
      const originalHours = {
        opensAt: original.opensAt,
        closesAt: original.closesAt,
        updatedAt: original.updatedAt,
      };
      await prisma.businessHours.upsert({
        where: { id: 'cafe' },
        create: { id: original.id, ...originalHours },
        update: originalHours,
      });
    } else {
      await prisma.businessHours.deleteMany({ where: { id: 'cafe' } });
    }
  };
}
