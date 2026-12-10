import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { AppLayout } from '@/components/app-layout';
import { AcceptLinkPage } from '@/pages/accept-link-page';
import { HomePage } from '@/pages/home-page';
import { LoginPage } from '@/pages/login-page';
import { AlbumPage } from '@/pages/wedding/album-page';
import { GalleryPage } from '@/pages/wedding/gallery-page';
import { GuestsPage } from '@/pages/wedding/guests-page';
import { InvitationsPage } from '@/pages/wedding/invitations-page';
import { MembersPage } from '@/pages/wedding/members-page';
import { ModerationPage } from '@/pages/wedding/moderation-page';
import { QuestionsPage } from '@/pages/wedding/questions-page';
import { ResponsesPage } from '@/pages/wedding/responses-page';
import { SettingsPage } from '@/pages/wedding/settings-page';
import { WeddingLayout } from '@/pages/wedding/wedding-layout';
import { SitePage } from '@/pages/wedding/site/site-page';
import { RequireSession } from '@/require-session';

// Витрина стиля — только в режиме разработки: в сборке условие ложно и модуль не попадает в бандл
const StylePage = import.meta.env.DEV
  ? lazy(() => import('@/pages/style-page').then(({ StylePage }) => ({ default: StylePage })))
  : null;

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/accept-link" element={<AcceptLinkPage />} />
      {StylePage && (
        <Route
          path="/style"
          element={
            <Suspense>
              <StylePage />
            </Suspense>
          }
        />
      )}
      <Route element={<RequireSession />}>
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="weddings/:weddingId" element={<WeddingLayout />}>
            <Route index element={<SettingsPage />} />
            <Route path="guests" element={<GuestsPage />} />
            <Route path="invitations" element={<InvitationsPage />} />
            <Route path="responses" element={<ResponsesPage />} />
            <Route path="questions" element={<QuestionsPage />} />
            <Route path="site" element={<SitePage />} />
            <Route path="gallery" element={<GalleryPage />} />
            <Route path="gallery/albums/:albumId" element={<AlbumPage />} />
            <Route path="gallery/queue" element={<ModerationPage />} />
            <Route path="members" element={<MembersPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
