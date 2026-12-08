import { defineConfig } from 'prisma/config';
import { localDatabaseUrl } from './src/shared/database-url.js';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL || localDatabaseUrl('wedding_dev') },
});
