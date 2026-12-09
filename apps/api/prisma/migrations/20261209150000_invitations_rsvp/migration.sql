-- Приглашения и RSVP (план invitations-rsvp, ADR-02, ADR-03, ADR-05).
-- Колонки с NOT NULL добавляются в три шага (добавить, заполнить, закрепить): так миграция
-- проходит и по базе, где уже есть строки.

-- Настройки свадьбы: срок ответа, адрес сайта, языки (ADR-02, ADR-03, ADR-05)
ALTER TABLE "WeddingSettings"
  ADD COLUMN "rsvpDeadline" TIMESTAMPTZ(3),
  ADD COLUMN "siteUrl" TEXT,
  ADD COLUMN "languages" TEXT[] DEFAULT ARRAY['ru']::TEXT[];

-- Язык приглашения семьи (ADR-05)
ALTER TABLE "Household" ADD COLUMN "locale" TEXT;

-- Приглашение: первое открытие и отметка «состав изменился» (ADR-02)
ALTER TABLE "Invitation"
  ADD COLUMN "openedAt" TIMESTAMPTZ(3),
  ADD COLUMN "membersChangedAt" TIMESTAMPTZ(3);

-- Составные ключи под внешние ключи ниже
CREATE UNIQUE INDEX "Guest_id_householdId_key" ON "Guest"("id", "householdId");
CREATE UNIQUE INDEX "Invitation_id_householdId_key" ON "Invitation"("id", "householdId");
CREATE UNIQUE INDEX "RSVP_id_invitationId_weddingId_key" ON "RSVP"("id", "invitationId", "weddingId");

-- Одно неотозванное приглашение на семью (ADR-02): в schema.prisma частичный индекс не выражен
CREATE UNIQUE INDEX "Invitation_householdId_active_key"
  ON "Invitation" ("householdId")
  WHERE "status" <> 'REVOKED';

-- Состав приглашения: семья приглашения и семья гостя совпадают
ALTER TABLE "InvitationMember" ADD COLUMN "householdId" UUID;
UPDATE "InvitationMember" AS m
  SET "householdId" = i."householdId"
  FROM "Invitation" AS i
  WHERE i."id" = m."invitationId";
ALTER TABLE "InvitationMember" ALTER COLUMN "householdId" SET NOT NULL;

ALTER TABLE "InvitationMember"
  ADD CONSTRAINT "InvitationMember_invitationId_householdId_fkey"
  FOREIGN KEY ("invitationId", "householdId") REFERENCES "Invitation"("id", "householdId")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- NO ACTION: гость удаляется каскадом через (guestId, weddingId); в другую семью его переносят
-- только после удаления из состава приглашений
ALTER TABLE "InvitationMember"
  ADD CONSTRAINT "InvitationMember_guestId_householdId_fkey"
  FOREIGN KEY ("guestId", "householdId") REFERENCES "Guest"("id", "householdId")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Ответ за гостя: «+1» и приглашение, в составе которого гость (ADR-03)
ALTER TABLE "RSVPGuestResponse"
  ADD COLUMN "invitationId" UUID,
  ADD COLUMN "plusOne" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "plusOneName" TEXT;
UPDATE "RSVPGuestResponse" AS r
  SET "invitationId" = s."invitationId"
  FROM "RSVP" AS s
  WHERE s."id" = r."rsvpId";
ALTER TABLE "RSVPGuestResponse" ALTER COLUMN "invitationId" SET NOT NULL;

ALTER TABLE "RSVPAnswer" ADD COLUMN "invitationId" UUID;
UPDATE "RSVPAnswer" AS a
  SET "invitationId" = s."invitationId"
  FROM "RSVP" AS s
  WHERE s."id" = a."rsvpId";
ALTER TABLE "RSVPAnswer" ALTER COLUMN "invitationId" SET NOT NULL;

-- Ответы привязаны к RSVP вместе с приглашением и свадьбой
ALTER TABLE "RSVPGuestResponse" DROP CONSTRAINT "RSVPGuestResponse_rsvpId_weddingId_fkey";
ALTER TABLE "RSVPAnswer" DROP CONSTRAINT "RSVPAnswer_rsvpId_weddingId_fkey";

ALTER TABLE "RSVPGuestResponse"
  ADD CONSTRAINT "RSVPGuestResponse_rsvpId_invitationId_weddingId_fkey"
  FOREIGN KEY ("rsvpId", "invitationId", "weddingId") REFERENCES "RSVP"("id", "invitationId", "weddingId")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RSVPAnswer"
  ADD CONSTRAINT "RSVPAnswer_rsvpId_invitationId_weddingId_fkey"
  FOREIGN KEY ("rsvpId", "invitationId", "weddingId") REFERENCES "RSVP"("id", "invitationId", "weddingId")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Ответ за гостя вне состава приглашения база не принимает (ADR-03).
-- У ответа на семью guestId пуст, и ключ не проверяется (MATCH SIMPLE).
ALTER TABLE "RSVPGuestResponse"
  ADD CONSTRAINT "RSVPGuestResponse_invitationId_guestId_fkey"
  FOREIGN KEY ("invitationId", "guestId") REFERENCES "InvitationMember"("invitationId", "guestId")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RSVPAnswer"
  ADD CONSTRAINT "RSVPAnswer_invitationId_guestId_fkey"
  FOREIGN KEY ("invitationId", "guestId") REFERENCES "InvitationMember"("invitationId", "guestId")
  ON DELETE CASCADE ON UPDATE CASCADE;
