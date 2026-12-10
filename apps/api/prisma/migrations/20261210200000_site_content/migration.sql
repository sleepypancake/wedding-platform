-- Наполнение сайта (план site-content, ADR-03): версия раздела для защиты от одновременных
-- правок, время сохранения и снимки опубликованного наполнения.

ALTER TABLE "WebsiteSection"
  ADD COLUMN "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "WebsitePublication" (
    "id" UUID NOT NULL,
    "websiteId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedById" UUID,

    CONSTRAINT "WebsitePublication_pkey" PRIMARY KEY ("id")
);

-- номер по порядку внутри сайта; последний снимок ищется по этому же индексу
CREATE UNIQUE INDEX "WebsitePublication_websiteId_number_key" ON "WebsitePublication"("websiteId", "number");

ALTER TABLE "WebsitePublication" ADD CONSTRAINT "WebsitePublication_websiteId_fkey"
  FOREIGN KEY ("websiteId") REFERENCES "WeddingWebsite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- удаление учётной записи историю публикаций не стирает
ALTER TABLE "WebsitePublication" ADD CONSTRAINT "WebsitePublication_publishedById_fkey"
  FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Сайт свадьбы: дизайн из реестра SITE_SCHEMAS (проверяет API)
ALTER TABLE "WeddingWebsite" ADD CONSTRAINT "WeddingWebsite_frontendKey_check"
  CHECK ("frontendKey" ~ '^[a-z0-9-]{1,40}$');
