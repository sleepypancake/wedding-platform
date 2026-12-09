import { connection } from 'next/server';
import { DayStory } from '@/components/day-story';
import { Hero } from '@/components/hero';
import { isApiAvailable } from '@/lib/api-status';

export default async function Page() {
  // состояние API проверяется при каждом открытии, а не при сборке
  await connection();
  const available = await isApiAvailable();

  return (
    <main>
      <Hero />
      <DayStory />
      <footer>
        <p role="status">{available ? 'API работает' : 'API недоступен'}</p>
      </footer>
    </main>
  );
}
