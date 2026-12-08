-- Email хранится только в нижнем регистре: уникальность не зависит от регистра.
-- Prisma CHECK-ограничения не видит: оно живёт только здесь.

UPDATE "User" SET "email" = lower("email") WHERE "email" <> lower("email");

ALTER TABLE "User"
  ADD CONSTRAINT "User_email_lowercase_check" CHECK ("email" = lower("email"));
