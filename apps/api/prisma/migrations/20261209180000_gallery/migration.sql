-- Фото и галерея (план gallery, ADR-02, ADR-03, ADR-04).
-- Колонки с NOT NULL добавляются в три шага (добавить, заполнить, закрепить): так миграция
-- проходит и по базе, где уже есть строки.

-- Файл: размеры обычного варианта, чтобы сайт знал их до загрузки (ADR-02)
ALTER TABLE "MediaAsset" ADD COLUMN "width" INTEGER, ADD COLUMN "height" INTEGER;
UPDATE "MediaAsset" SET "width" = 0, "height" = 0 WHERE "width" IS NULL;
ALTER TABLE "MediaAsset" ALTER COLUMN "width" SET NOT NULL, ALTER COLUMN "height" SET NOT NULL;

-- Порядок альбомов
ALTER TABLE "GalleryAlbum" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "GalleryAlbum_galleryId_sortOrder_idx" ON "GalleryAlbum"("galleryId", "sortOrder");

-- Пароль возможен только у открытого альбома (ADR-03): в schema.prisma проверки не выражены
UPDATE "GalleryAlbum" SET "passwordHash" = NULL WHERE "visibility" <> 'PUBLIC';
ALTER TABLE "GalleryAlbum"
  ADD CONSTRAINT "GalleryAlbum_password_only_public_check"
  CHECK ("passwordHash" IS NULL OR "visibility" = 'PUBLIC');

-- Фото: приглашение гостя, приславшего снимок (ADR-04)
ALTER TABLE "GalleryPhoto" ADD COLUMN "uploadedByInvitationId" UUID;

CREATE INDEX "GalleryPhoto_albumId_moderationStatus_uploadedAt_idx"
  ON "GalleryPhoto"("albumId", "moderationStatus", "uploadedAt");
CREATE INDEX "GalleryPhoto_weddingId_moderationStatus_idx"
  ON "GalleryPhoto"("weddingId", "moderationStatus");
CREATE INDEX "GalleryPhoto_uploadedByInvitationId_idx" ON "GalleryPhoto"("uploadedByInvitationId");

-- Ключ составной (приглашение, свадьба): фото не привязать к приглашению чужой свадьбы.
-- При удалении приглашения пустеет только uploadedByInvitationId: weddingId обязателен.
-- Prisma такого действия не выражает (в схеме NoAction), поэтому ограничение задано здесь.
ALTER TABLE "GalleryPhoto"
  ADD CONSTRAINT "GalleryPhoto_uploadedByInvitationId_weddingId_fkey"
  FOREIGN KEY ("uploadedByInvitationId", "weddingId") REFERENCES "Invitation"("id", "weddingId")
  ON DELETE SET NULL ("uploadedByInvitationId") ON UPDATE NO ACTION;
