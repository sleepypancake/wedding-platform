import { Navigate, Route, Routes } from 'react-router';
import { HomePage } from '@/pages/home-page';
import { LoginPage } from '@/pages/login-page';
import { RequireSession } from '@/require-session';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireSession />}>
        <Route index element={<HomePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
