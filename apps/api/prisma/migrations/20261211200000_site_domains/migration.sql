-- Адреса сайта (план site-domains, ADR-01): вид адреса, перенос siteUrl в Domain и удаление
-- WebsiteLocale (языки остаются в WeddingSettings.languages, ADR-04).

CREATE TYPE "DomainKind" AS ENUM ('SUBDOMAIN', 'CUSTOM');

ALTER TABLE "Domain" ADD COLUMN "kind" "DomainKind" NOT NULL DEFAULT 'CUSTOM';

-- адреса сайта ищутся по сайту; один основной — частичным индексом из первой миграции
CREATE INDEX "Domain_websiteId_idx" ON "Domain"("websiteId");

-- перенос siteUrl: начало
-- У свадьбы с сайтом адрес из настроек становится основным проверенным адресом сайта: им уже
-- открывали сайт и выдавали ссылки. Хост — как его ищет API: нижний регистр, без :80/:443.
-- Не переносятся адрес, занятый другой свадьбой, IP, другой порт (кроме *.localhost) и
-- не-ASCII имя — у такой свадьбы siteUrl остаётся запасным адресом ссылок, свой адрес
-- добавит администратор. Свадьбам без сайта (демо на WEDDING_ID) поле остаётся как есть.
WITH candidates AS (
  SELECT w."id" AS "websiteId",
         regexp_replace(lower(substring(s."siteUrl" FROM '^https?://([^/]+)/?$')), ':(80|443)$', '') AS host
  FROM "WeddingSettings" s
  JOIN "WeddingWebsite" w ON w."weddingId" = s."weddingId"
  WHERE s."siteUrl" ~ '^https?://[^/]+/?$'
)
INSERT INTO "Domain" ("id", "websiteId", "hostname", "kind", "isPrimary", "verifiedAt", "createdAt")
SELECT gen_random_uuid(), c."websiteId", c.host, 'CUSTOM', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM candidates c
WHERE (
    (c.host ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]([a-z0-9-]*[a-z0-9])?$')
    OR c.host ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)*localhost(:[0-9]{1,5})?$'
  )
  AND NOT EXISTS (SELECT 1 FROM "Domain" d WHERE d."websiteId" = c."websiteId" AND d."isPrimary")
ON CONFLICT ("hostname") DO NOTHING;

UPDATE "WeddingSettings" s
SET "siteUrl" = NULL
FROM "WeddingWebsite" w
JOIN "Domain" d ON d."websiteId" = w."id"
WHERE w."weddingId" = s."weddingId"
  AND d."hostname" = regexp_replace(lower(substring(s."siteUrl" FROM '^https?://([^/]+)/?$')), ':(80|443)$', '');
-- перенос siteUrl: конец

DROP TABLE "WebsiteLocale";
