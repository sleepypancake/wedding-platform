-- Частичные уникальные индексы (ADR-03, п. 5): в schema.prisma они не выражены.

-- Один основной домен на сайт
CREATE UNIQUE INDEX "Domain_websiteId_primary_key"
  ON "Domain" ("websiteId")
  WHERE "isPrimary";

-- Один язык по умолчанию на сайт
CREATE UNIQUE INDEX "WebsiteLocale_websiteId_default_key"
  ON "WebsiteLocale" ("websiteId")
  WHERE "isDefault";

-- Один ответ гостя на вопрос
CREATE UNIQUE INDEX "RSVPAnswer_rsvpId_questionId_guestId_key"
  ON "RSVPAnswer" ("rsvpId", "questionId", "guestId")
  WHERE "guestId" IS NOT NULL;

-- Один ответ семьи на вопрос
CREATE UNIQUE INDEX "RSVPAnswer_rsvpId_questionId_household_key"
  ON "RSVPAnswer" ("rsvpId", "questionId")
  WHERE "guestId" IS NULL;
