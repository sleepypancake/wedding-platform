import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// все файлы тестов идут параллельно, и под нагрузкой разбор файла или запрос дольше секунды
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
});
