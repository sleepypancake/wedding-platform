-- Адреса сайта (план site-domains, ADR-01): вид адреса, перенос siteUrl в Domain и удаление
-- WebsiteLocale (языки остаются в WeddingSettings.languages, ADR-04).

CREATE TYPE "DomainKind" AS ENUM ('SUBDOMAIN', 'CUSTOM');

ALTER TABLE "Domain" ADD COLUMN "kind" "DomainKind" NOT NULL DEFAULT 'CUSTOM';

-- адреса сайта ищутся по сайту; один основной — частичным индексом из первой миграции
CREATE INDEX "Domain_websiteId_idx" ON "Domain"("websiteId");

-- перенос siteUrl: начало
-- У свадьбы с сайтом адрес из настроек становится основным проверенным адресом сайта: им уже
-- открывали сайт и выдавали ссылки. Адрес, занятый другой свадьбой, не переносится — у такой
-- свадьбы siteUrl остаётся запасным адресом ссылок. Свадьбам без сайта (демо на WEDDING_ID)
-- поле остаётся как есть.
INSERT INTO "Domain" ("id", "websiteId", "hostname", "kind", "isPrimary", "verifiedAt", "createdAt")
SELECT gen_random_uuid(), w."id", lower(substring(s."siteUrl" FROM '^https?://([^/]+)/?$')),
       'CUSTOM', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "WeddingSettings" s
JOIN "WeddingWebsite" w ON w."weddingId" = s."weddingId"
WHERE s."siteUrl" ~ '^https?://[^/]+/?$'
  AND NOT EXISTS (SELECT 1 FROM "Domain" d WHERE d."websiteId" = w."id" AND d."isPrimary")
ON CONFLICT ("hostname") DO NOTHING;

UPDATE "WeddingSettings" s
SET "siteUrl" = NULL
FROM "WeddingWebsite" w
JOIN "Domain" d ON d."websiteId" = w."id"
WHERE w."weddingId" = s."weddingId"
  AND d."hostname" = lower(substring(s."siteUrl" FROM '^https?://([^/]+)/?$'));
-- перенос siteUrl: конец

DROP TABLE "WebsiteLocale";
