import { ApiStatus } from '@/api-status';

export function App() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 p-4">
      <h1 className="text-2xl font-semibold">Wedding Platform</h1>
      <ApiStatus />
    </main>
  );
}
