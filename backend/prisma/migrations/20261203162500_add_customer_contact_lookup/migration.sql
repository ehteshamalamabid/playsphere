ALTER TABLE "User"
ADD COLUMN "contactNumber" VARCHAR(15);

ALTER TABLE "Reservation"
ADD COLUMN "guestContactNormalized" VARCHAR(100);

ALTER TABLE "ReservationHold"
ADD COLUMN "guestContactNormalized" VARCHAR(100);

ALTER TABLE "GamingSession"
ADD COLUMN "guestContactNormalized" VARCHAR(100);

UPDATE "Reservation"
SET "guestContactNormalized" = CASE
  WHEN regexp_replace("guestContact", '[^0-9]', '', 'g') LIKE '00880%'
    THEN substring(regexp_replace("guestContact", '[^0-9]', '', 'g') FROM 3)
  WHEN regexp_replace("guestContact", '[^0-9]', '', 'g') LIKE '0%'
    AND length(regexp_replace("guestContact", '[^0-9]', '', 'g')) = 11
    THEN '880' || substring(regexp_replace("guestContact", '[^0-9]', '', 'g') FROM 2)
  ELSE NULLIF(regexp_replace("guestContact", '[^0-9]', '', 'g'), '')
END
WHERE "guestContact" IS NOT NULL;

UPDATE "ReservationHold"
SET "guestContactNormalized" = CASE
  WHEN regexp_replace("guestContact", '[^0-9]', '', 'g') LIKE '00880%'
    THEN substring(regexp_replace("guestContact", '[^0-9]', '', 'g') FROM 3)
  WHEN regexp_replace("guestContact", '[^0-9]', '', 'g') LIKE '0%'
    AND length(regexp_replace("guestContact", '[^0-9]', '', 'g')) = 11
    THEN '880' || substring(regexp_replace("guestContact", '[^0-9]', '', 'g') FROM 2)
  ELSE NULLIF(regexp_replace("guestContact", '[^0-9]', '', 'g'), '')
END
WHERE "guestContact" IS NOT NULL;

UPDATE "GamingSession"
SET "guestContactNormalized" = CASE
  WHEN regexp_replace("guestContact", '[^0-9]', '', 'g') LIKE '00880%'
    THEN substring(regexp_replace("guestContact", '[^0-9]', '', 'g') FROM 3)
  WHEN regexp_replace("guestContact", '[^0-9]', '', 'g') LIKE '0%'
    AND length(regexp_replace("guestContact", '[^0-9]', '', 'g')) = 11
    THEN '880' || substring(regexp_replace("guestContact", '[^0-9]', '', 'g') FROM 2)
  ELSE NULLIF(regexp_replace("guestContact", '[^0-9]', '', 'g'), '')
END
WHERE "guestContact" IS NOT NULL;

CREATE INDEX "User_contactNumber_idx" ON "User"("contactNumber");
CREATE INDEX "Reservation_guestContactNormalized_idx"
ON "Reservation"("guestContactNormalized");
CREATE INDEX "ReservationHold_guestContactNormalized_idx"
ON "ReservationHold"("guestContactNormalized");
CREATE INDEX "GamingSession_guestContactNormalized_idx"
ON "GamingSession"("guestContactNormalized");
