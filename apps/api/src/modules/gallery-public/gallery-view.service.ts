import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  PublicAlbum,
  PublicAlbumPhotos,
  PublicGallery,
  UnlockAlbumResponse,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { MediaUrls } from '../../infrastructure/storage/media-urls.js';
import { GalleryModules } from '../gallery/gallery-modules.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { activeInvitationWhere } from '../rsvp/active-invitation.js';
import { AlbumAccess } from './album-access.js';

// Закрытый, несуществующий и чужой альбом, неверный пароль — один и тот же ответ (ADR-03)
const hidden = () => new NotFoundException();

const albumSelect = {
  id: true,
  weddingId: true,
  name: true,
  visibility: true,
  passwordHash: true,
} satisfies Prisma.GalleryAlbumSelect;

type AlbumRow = Prisma.GalleryAlbumGetPayload<{ select: typeof albumSelect }>;
type Visibility = 'PUBLIC' | 'INVITATION_ONLY';

@Injectable()
export class GalleryViewService {
  // Хеш для проверки там, где альбома или пароля нет: время ответа не выдаёт причину
  private dummyHash: Promise<string> | undefined;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(GalleryModules) private readonly modules: GalleryModules,
    @Inject(MediaUrls) private readonly urls: MediaUrls,
    @Inject(AlbumAccess) private readonly access: AlbumAccess,
  ) {}

  // Открытые альбомы свадьбы: сайт знает свою свадьбу по настройке WEDDING_ID
  async publicGallery(weddingId: string): Promise<PublicGallery> {
    const wedding = await this.prisma.wedding.findUnique({
      where: { id: weddingId },
      select: { id: true },
    });
    if (!wedding) throw hidden();

    return { albums: await this.albums(weddingId, ['PUBLIC']) };
  }

  // Открытые альбомы и альбомы «только по приглашению» для гостя с действующей ссылкой
  async guestGallery(token: string): Promise<PublicGallery> {
    const invitation = await this.invitation(token);
    if (!invitation) throw hidden();

    return { albums: await this.albums(invitation.weddingId, ['PUBLIC', 'INVITATION_ONLY']) };
  }

  async unlock(albumId: string, password: string): Promise<UnlockAlbumResponse> {
    const album = await this.findAlbum(albumId);
    const open =
      album?.visibility === 'PUBLIC' &&
      album.passwordHash !== null &&
      (await this.modules.isEnabled(album.weddingId, 'GALLERY'));
    // проверка выполняется всегда: ответ о «нет такого» не быстрее ответа об «неверном пароле»
    const matches = await verifyPassword(
      open && album?.passwordHash ? album.passwordHash : await this.dummy(),
      password,
    );
    if (!open || !album?.passwordHash || !matches) throw hidden();

    return this.access.issue(album.id, album.passwordHash);
  }

  // Видимость, пароль и срок приглашения проверяются при каждом запросе (ADR-03)
  async albumPhotos(
    albumId: string,
    credentials: { invitationToken: string | null; albumAccess: string | undefined },
  ): Promise<PublicAlbumPhotos> {
    const album = await this.findAlbum(albumId);
    if (!album || !(await this.modules.isEnabled(album.weddingId, 'GALLERY'))) throw hidden();
    if (!(await this.mayView(album, credentials))) throw hidden();

    const rows = await this.prisma.galleryPhoto.findMany({
      where: { albumId: album.id, weddingId: album.weddingId, moderationStatus: 'APPROVED' },
      select: {
        id: true,
        mediaAsset: { select: { id: true, width: true, height: true } },
      },
      orderBy: [{ uploadedAt: 'asc' }, { id: 'asc' }],
    });
    const expiresAt = this.urls.expiresAt();
    const photos = await Promise.all(
      rows.map(async ({ id, mediaAsset }) => ({
        id,
        width: mediaAsset.width,
        height: mediaAsset.height,
        ...(await this.urls.links({ id: mediaAsset.id, weddingId: album.weddingId }, expiresAt)),
      })),
    );

    return {
      album: this.present(album as AlbumRow & { visibility: Visibility }, photos.length),
      photos,
      linksExpireAt: expiresAt.toISOString(),
    };
  }

  private async mayView(
    album: AlbumRow,
    {
      invitationToken,
      albumAccess,
    }: { invitationToken: string | null; albumAccess: string | undefined },
  ): Promise<boolean> {
    switch (album.visibility) {
      case 'PRIVATE':
        return false;
      case 'INVITATION_ONLY': {
        const invitation = invitationToken ? await this.invitation(invitationToken) : null;
        // приглашение другой свадьбы не годится
        return invitation?.weddingId === album.weddingId;
      }
      case 'PUBLIC':
        return (
          album.passwordHash === null ||
          this.access.verify(album.id, album.passwordHash, albumAccess)
        );
    }
  }

  private async albums(weddingId: string, visibilities: Visibility[]): Promise<PublicAlbum[]> {
    if (!(await this.modules.isEnabled(weddingId, 'GALLERY'))) return [];

    const rows = await this.prisma.galleryAlbum.findMany({
      where: { weddingId, visibility: { in: visibilities } },
      select: albumSelect,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    const counts = await this.prisma.galleryPhoto.groupBy({
      by: ['albumId'],
      where: {
        weddingId,
        moderationStatus: 'APPROVED',
        albumId: { in: rows.map((row) => row.id) },
      },
      _count: true,
    });

    return rows.map((row) =>
      this.present(
        row as AlbumRow & { visibility: Visibility },
        counts.find((item) => item.albumId === row.id)?._count ?? 0,
      ),
    );
  }

  private present(album: AlbumRow & { visibility: Visibility }, photoCount: number): PublicAlbum {
    return {
      id: album.id,
      name: album.name,
      visibility: album.visibility,
      locked: album.passwordHash !== null,
      photoCount,
    };
  }

  private findAlbum(albumId: string) {
    return this.prisma.galleryAlbum.findUnique({ where: { id: albumId }, select: albumSelect });
  }

  private invitation(token: string) {
    return this.prisma.invitation.findFirst({
      where: activeInvitationWhere(token),
      select: { id: true, weddingId: true },
    });
  }

  private dummy(): Promise<string> {
    this.dummyHash ??= hashPassword('test-dummy-password');
    return this.dummyHash;
  }
}
