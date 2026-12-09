import { z } from 'zod';
import { textSchema } from './text.js';

// Пределы и размеры — ADR-02 (загрузка и обработка), ADR-04 (гости), ADR-05 (место на диске).
// Поднимаются здесь: API и сайты читают одни и те же значения.
export const ALBUM_NAME_MAX_LENGTH = 100;
export const ALBUM_PASSWORD_MIN_LENGTH = 4;
export const ALBUM_PASSWORD_MAX_LENGTH = 100;
// список альбомов отдаётся целиком, без страниц
export const ALBUMS_PER_WEDDING_LIMIT = 50;

export const PHOTOS_PER_WEDDING_LIMIT = 2000;
export const MEDIA_BYTES_PER_WEDDING_LIMIT = 10 * 1024 ** 3;
export const GUEST_PHOTOS_PER_INVITATION_LIMIT = 30;
export const GUEST_PHOTOS_PER_WEDDING_LIMIT = 1000;

export const UPLOAD_MAX_BYTES = 20 * 1024 ** 2;
export const UPLOAD_MAX_PIXELS = 50_000_000;
export const UPLOAD_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

// длинная сторона миниатюры и обычного размера, пиксели
export const THUMB_MAX_SIDE = 480;
export const DISPLAY_MAX_SIDE = 2000;

// Заголовок с отметкой доступа к альбому с паролем (ADR-03)
export const ALBUM_ACCESS_HEADER = 'x-album-access';

export const galleryVisibilitySchema = z.enum(['PUBLIC', 'PRIVATE', 'INVITATION_ONLY']);
export const moderationStatusSchema = z.enum(['PENDING', 'APPROVED', 'REJECTED']);

export type GalleryVisibility = z.infer<typeof galleryVisibilitySchema>;
export type ModerationStatus = z.infer<typeof moderationStatusSchema>;

const albumNameSchema = textSchema.min(1).max(ALBUM_NAME_MAX_LENGTH);

// Пароль не обрезается: пробелы по краям могут быть частью пароля
export const albumPasswordSchema = z
  .string()
  .min(ALBUM_PASSWORD_MIN_LENGTH)
  .max(ALBUM_PASSWORD_MAX_LENGTH)
  .refine((value) => !value.includes('\u0000'), 'Недопустимый символ');

// ---------- альбомы и фото для пары ----------

export const createAlbumRequestSchema = z.object({
  name: albumNameSchema,
  visibility: galleryVisibilitySchema.optional(),
  // пароль возможен только у открытого альбома (ADR-03)
  password: albumPasswordSchema.nullable().optional(),
});

// password: строка — задать, null — убрать, не указан — не менять
export const updateAlbumRequestSchema = z.object({
  name: albumNameSchema.optional(),
  visibility: galleryVisibilitySchema.optional(),
  password: albumPasswordSchema.nullable().optional(),
});

export const reorderAlbumsRequestSchema = z.object({
  albumIds: z.array(z.guid()).min(1).max(ALBUMS_PER_WEDDING_LIMIT),
});

export const albumSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  visibility: galleryVisibilitySchema,
  // сам пароль наружу не уходит (ADR-03)
  hasPassword: z.boolean(),
  sortOrder: z.number().int(),
  // одобренные фото и фото, ожидающие проверки
  photoCount: z.number().int(),
  pendingCount: z.number().int(),
  createdAt: z.string(),
});

// Кто загрузил: приглашение гостя (ADR-04); null — загрузила пара или приглашение удалено
export const photoUploaderSchema = z
  .object({ invitationId: z.uuid(), householdName: z.string() })
  .nullable();

export const photoSchema = z.object({
  id: z.uuid(),
  albumId: z.uuid(),
  status: moderationStatusSchema,
  uploadedAt: z.string(),
  // размеры обычного варианта: вёрстка не прыгает
  width: z.number().int(),
  height: z.number().int(),
  mimeType: z.string(),
  // всё место, которое фото занимает в хранилище (три файла)
  sizeBytes: z.number().int(),
  thumbUrl: z.string(),
  displayUrl: z.string(),
  uploadedBy: photoUploaderSchema,
});

// status — решение пары; albumId — перенос в другой альбом той же свадьбы
export const updatePhotoRequestSchema = z.object({
  status: moderationStatusSchema.optional(),
  albumId: z.guid().optional(),
});

export const photoListQuerySchema = z.object({
  status: moderationStatusSchema.optional(),
});

// ---------- модули свадьбы ----------

export const WEDDING_MODULE_KEYS = ['GALLERY', 'GUEST_UPLOADS'] as const;
export const weddingModuleKeySchema = z.enum(WEDDING_MODULE_KEYS);

export type WeddingModuleKey = z.infer<typeof weddingModuleKeySchema>;

// Настройки модуля; у GALLERY их нет, у GUEST_UPLOADS — альбом для фото гостей (ADR-04)
export const weddingModuleConfigSchema = z.object({ albumId: z.guid().nullable().optional() });

export const weddingModuleSchema = z.object({
  moduleKey: weddingModuleKeySchema,
  enabled: z.boolean(),
  config: z.object({ albumId: z.uuid().nullable().optional() }),
});

// enabled меняет администратор платформы, config — пара (ADR-04)
export const updateWeddingModuleRequestSchema = z.object({
  enabled: z.boolean().optional(),
  config: weddingModuleConfigSchema.optional(),
});

// ---------- просмотр гостем ----------

// Видимость гостю: PRIVATE ему не показывается (ADR-03)
export const publicAlbumSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  visibility: z.enum(['PUBLIC', 'INVITATION_ONLY']),
  // нужен пароль, чтобы открыть
  locked: z.boolean(),
  photoCount: z.number().int(),
});

export const publicGallerySchema = z.object({ albums: z.array(publicAlbumSchema) });

export const publicPhotoSchema = z.object({
  id: z.uuid(),
  width: z.number().int(),
  height: z.number().int(),
  // подписанные ссылки со сроком жизни: оригинал гостю не выдаётся никогда (ADR-03)
  thumbUrl: z.string(),
  displayUrl: z.string(),
});

export const publicAlbumPhotosSchema = z.object({
  album: publicAlbumSchema,
  photos: z.array(publicPhotoSchema),
  // когда перестают работать ссылки на файлы
  linksExpireAt: z.string(),
});

export const unlockAlbumRequestSchema = z.object({
  password: z.string().min(1).max(ALBUM_PASSWORD_MAX_LENGTH),
});

export const unlockAlbumResponseSchema = z.object({
  // подписанная отметка; хранится в sessionStorage и шлётся в ALBUM_ACCESS_HEADER
  access: z.string(),
  expiresAt: z.string(),
});

// ---------- фото от гостей ----------

export const guestUploadSchema = z.object({
  id: z.uuid(),
  status: moderationStatusSchema,
  uploadedAt: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  thumbUrl: z.string(),
});

export const guestUploadsSchema = z.object({
  // модуль включён и для фото гостей выбран альбом
  enabled: z.boolean(),
  // сколько ещё фото можно загрузить по этому приглашению
  remaining: z.number().int(),
  items: z.array(guestUploadSchema),
});

export type CreateAlbumRequest = z.infer<typeof createAlbumRequestSchema>;
export type UpdateAlbumRequest = z.infer<typeof updateAlbumRequestSchema>;
export type ReorderAlbumsRequest = z.infer<typeof reorderAlbumsRequestSchema>;
export type Album = z.infer<typeof albumSchema>;
export type Photo = z.infer<typeof photoSchema>;
export type UpdatePhotoRequest = z.infer<typeof updatePhotoRequestSchema>;
export type PhotoListQuery = z.infer<typeof photoListQuerySchema>;
export type WeddingModule = z.infer<typeof weddingModuleSchema>;
export type UpdateWeddingModuleRequest = z.infer<typeof updateWeddingModuleRequestSchema>;
export type PublicAlbum = z.infer<typeof publicAlbumSchema>;
export type PublicGallery = z.infer<typeof publicGallerySchema>;
export type PublicPhoto = z.infer<typeof publicPhotoSchema>;
export type PublicAlbumPhotos = z.infer<typeof publicAlbumPhotosSchema>;
export type UnlockAlbumRequest = z.infer<typeof unlockAlbumRequestSchema>;
export type UnlockAlbumResponse = z.infer<typeof unlockAlbumResponseSchema>;
export type GuestUpload = z.infer<typeof guestUploadSchema>;
export type GuestUploads = z.infer<typeof guestUploadsSchema>;
