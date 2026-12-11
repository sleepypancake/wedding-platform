-- История правок ответа (план rsvp-site, ADR-03): кто сохранил версию. Старые записи остаются
-- без автора (source = NULL) и показываются как «до появления истории».

CREATE TYPE "RsvpSource" AS ENUM ('GUEST', 'ADMIN');

ALTER TABLE "RSVPHistory"
  ADD COLUMN "source" "RsvpSource",
  ADD COLUMN "actorUserId" UUID;

-- удаление учётной записи историю не стирает: автор становится «участник удалён»
ALTER TABLE "RSVPHistory" ADD CONSTRAINT "RSVPHistory_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "RSVPHistory_actorUserId_idx" ON "RSVPHistory"("actorUserId");

-- автор-участник бывает только у версии из админки
ALTER TABLE "RSVPHistory" ADD CONSTRAINT "RSVPHistory_actor_source_check"
  CHECK ("actorUserId" IS NULL OR "source" = 'ADMIN');
