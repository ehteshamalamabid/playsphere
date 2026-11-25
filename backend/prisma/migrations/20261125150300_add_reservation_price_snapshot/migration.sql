-- Add nullable pricing snapshots. Existing reservations remain NULL because
-- their historical rates and estimates cannot be reliably reconstructed.
ALTER TABLE "Reservation"
ADD COLUMN "estimatedCost" DECIMAL(12,2),
ADD COLUMN "hourlyRateSnapshot" DECIMAL(12,2);
