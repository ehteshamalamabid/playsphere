-- CreateEnum
CREATE TYPE "PaymentVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'LATE_MANUAL_HANDLING');

-- CreateEnum
CREATE TYPE "ReservationHoldStatus" AS ENUM ('ACTIVE', 'CONFIRMED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'APPROVED', 'PROCESSED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PaymentKind" AS ENUM ('ADVANCE', 'FINAL', 'WALK_IN', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "PaymentActionType" AS ENUM ('SUBMITTED', 'VERIFIED', 'REJECTED', 'REFUND_APPROVED', 'REFUND_PROCESSED', 'FORFEITED', 'MANUAL_HANDLING', 'ALLOCATED', 'TRANSFERRED', 'TRANSFER_CONSENTED', 'HOLD_EXPIRED');

-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'PARTIALLY_PAID';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'PARTIALLY_REFUNDED';

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_sessionId_fkey";

-- AlterTable
ALTER TABLE "Payment"
ADD COLUMN "holdId" TEXT,
ADD COLUMN "kind" "PaymentKind" NOT NULL DEFAULT 'ADJUSTMENT',
ADD COLUMN "reservationId" TEXT,
ADD COLUMN "verificationNote" TEXT,
ADD COLUMN "verificationStatus" "PaymentVerificationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN "verifiedAt" TIMESTAMP(3),
ADD COLUMN "verifiedById" TEXT,
ALTER COLUMN "method" SET NOT NULL;

-- CreateTable
CREATE TABLE "ReservationHold" (
    "id" TEXT NOT NULL,
    "stationId" TEXT NOT NULL,
    "customerId" TEXT,
    "createdById" TEXT NOT NULL,
    "reservationId" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "hourlyRateSnapshot" DECIMAL(12,2) NOT NULL,
    "estimatedCost" DECIMAL(12,2) NOT NULL,
    "advanceAmount" DECIMAL(12,2) NOT NULL,
    "status" "ReservationHoldStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "guestName" TEXT,
    "guestContact" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ReservationHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "reservationId" TEXT,
    "sessionId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentRefund" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "approvedById" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" TEXT NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "requestKey" TEXT,
    "reference" TEXT,
    "reason" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentRefund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAction" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT,
    "holdId" TEXT,
    "refundId" TEXT,
    "reservationId" TEXT,
    "sessionId" TEXT,
    "actorId" TEXT NOT NULL,
    "action" "PaymentActionType" NOT NULL,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentAction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReservationHold_reservationId_key" ON "ReservationHold"("reservationId");
CREATE INDEX "ReservationHold_stationId_startAt_endAt_status_idx" ON "ReservationHold"("stationId", "startAt", "endAt", "status");
CREATE INDEX "ReservationHold_customerId_status_idx" ON "ReservationHold"("customerId", "status");
CREATE INDEX "ReservationHold_expiresAt_status_idx" ON "ReservationHold"("expiresAt", "status");
CREATE INDEX "PaymentAllocation_paymentId_idx" ON "PaymentAllocation"("paymentId");
CREATE INDEX "PaymentAllocation_reservationId_idx" ON "PaymentAllocation"("reservationId");
CREATE INDEX "PaymentAllocation_sessionId_idx" ON "PaymentAllocation"("sessionId");
CREATE INDEX "PaymentRefund_paymentId_idx" ON "PaymentRefund"("paymentId");
CREATE INDEX "PaymentRefund_approvedById_idx" ON "PaymentRefund"("approvedById");
CREATE INDEX "PaymentRefund_status_createdAt_idx" ON "PaymentRefund"("status", "createdAt");
CREATE INDEX "PaymentAction_paymentId_createdAt_idx" ON "PaymentAction"("paymentId", "createdAt");
CREATE INDEX "PaymentAction_holdId_createdAt_idx" ON "PaymentAction"("holdId", "createdAt");
CREATE INDEX "PaymentAction_refundId_createdAt_idx" ON "PaymentAction"("refundId", "createdAt");
CREATE INDEX "PaymentAction_reservationId_createdAt_idx" ON "PaymentAction"("reservationId", "createdAt");
CREATE INDEX "PaymentAction_sessionId_createdAt_idx" ON "PaymentAction"("sessionId", "createdAt");
CREATE INDEX "PaymentAction_actorId_createdAt_idx" ON "PaymentAction"("actorId", "createdAt");
CREATE INDEX "Payment_reservationId_idx" ON "Payment"("reservationId");
CREATE INDEX "Payment_holdId_idx" ON "Payment"("holdId");
CREATE INDEX "Payment_verifiedById_idx" ON "Payment"("verifiedById");
CREATE INDEX "Payment_verificationStatus_status_idx" ON "Payment"("verificationStatus", "status");
CREATE UNIQUE INDEX "Payment_method_reference_key" ON "Payment"("method", "reference");
CREATE UNIQUE INDEX "PaymentRefund_requestKey_key" ON "PaymentRefund"("requestKey");

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_positive_check" CHECK ("amount" > 0);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_method_supported_check" CHECK ("method" IN ('CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK_TRANSFER'));
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_target_check" CHECK (
    (("reservationId" IS NOT NULL)::int + ("sessionId" IS NOT NULL)::int <= 1)
    AND (("reservationId" IS NOT NULL)::int + ("sessionId" IS NOT NULL)::int + ("holdId" IS NOT NULL)::int >= 1)
);
ALTER TABLE "ReservationHold" ADD CONSTRAINT "ReservationHold_advance_positive_check" CHECK ("advanceAmount" > 0);
ALTER TABLE "ReservationHold" ADD CONSTRAINT "ReservationHold_pricing_positive_check" CHECK ("hourlyRateSnapshot" > 0 AND "estimatedCost" > 0);
ALTER TABLE "ReservationHold" ADD CONSTRAINT "ReservationHold_interval_check" CHECK ("startAt" < "endAt");
ALTER TABLE "ReservationHold" ADD CONSTRAINT "ReservationHold_exact_expiry_check" CHECK ("expiresAt" = "createdAt" + INTERVAL '10 minutes');
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_amount_positive_check" CHECK ("amount" > 0);
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_exactly_one_target_check" CHECK (("reservationId" IS NOT NULL)::int + ("sessionId" IS NOT NULL)::int = 1);
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_amount_positive_check" CHECK ("amount" > 0);
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_method_supported_check" CHECK ("method" IN ('CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK_TRANSFER'));

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GamingSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_holdId_fkey" FOREIGN KEY ("holdId") REFERENCES "ReservationHold"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReservationHold" ADD CONSTRAINT "ReservationHold_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "Station"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReservationHold" ADD CONSTRAINT "ReservationHold_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReservationHold" ADD CONSTRAINT "ReservationHold_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReservationHold" ADD CONSTRAINT "ReservationHold_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GamingSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentAction" ADD CONSTRAINT "PaymentAction_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentAction" ADD CONSTRAINT "PaymentAction_holdId_fkey" FOREIGN KEY ("holdId") REFERENCES "ReservationHold"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentAction" ADD CONSTRAINT "PaymentAction_refundId_fkey" FOREIGN KEY ("refundId") REFERENCES "PaymentRefund"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentAction" ADD CONSTRAINT "PaymentAction_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentAction" ADD CONSTRAINT "PaymentAction_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GamingSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentAction" ADD CONSTRAINT "PaymentAction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
