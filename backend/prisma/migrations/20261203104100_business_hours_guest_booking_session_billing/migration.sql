CREATE TABLE "BusinessHours" (
  "id" TEXT NOT NULL DEFAULT 'cafe',
  "opensAt" VARCHAR(5) NOT NULL,
  "closesAt" VARCHAR(5) NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BusinessHours_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BusinessHours_hours_check" CHECK (
    "opensAt" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'
    AND "closesAt" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'
    AND "opensAt" < "closesAt"
  )
);

ALTER TABLE "Reservation"
ADD COLUMN "categoryNameSnapshot" VARCHAR(100);

ALTER TABLE "ReservationHold"
ADD COLUMN "categoryNameSnapshot" VARCHAR(100),
ADD COLUMN "requestKey" TEXT,
ADD COLUMN "guestAccessTokenHash" TEXT,
ALTER COLUMN "createdById" DROP NOT NULL;

ALTER TABLE "GamingSession"
ADD COLUMN "categoryNameSnapshot" VARCHAR(100),
ADD COLUMN "actualBillableBlocks" INTEGER,
ADD COLUMN "estimatedBillableBlocks" INTEGER,
ADD COLUMN "billableBlocks" INTEGER,
ADD COLUMN "calculatedCharge" DECIMAL(12,2);

ALTER TABLE "Payment"
ADD COLUMN "requestKey" TEXT,
ALTER COLUMN "recordedById" DROP NOT NULL;

ALTER TABLE "PaymentAction"
ALTER COLUMN "actorId" DROP NOT NULL;

CREATE UNIQUE INDEX "ReservationHold_requestKey_key"
ON "ReservationHold"("requestKey");
CREATE UNIQUE INDEX "ReservationHold_guestAccessTokenHash_key"
ON "ReservationHold"("guestAccessTokenHash");
CREATE UNIQUE INDEX "Payment_requestKey_key"
ON "Payment"("requestKey");
