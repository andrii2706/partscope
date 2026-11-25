import dotenv from 'dotenv';
import { defineConfig } from 'drizzle-kit';

dotenv.config({ override: true, quiet: true });

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgresql://partscope:partscope@localhost:5433/partscope',
  },
});
