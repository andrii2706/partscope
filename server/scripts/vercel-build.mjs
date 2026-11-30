/**
 * Збірка для Vercel (Build Output API): .vercel/output у корені репозиторію.
 *   static/            — зібраний клієнт (Vite) + загальні демо-схеми /uploads/diagrams/demo-*.svg
 *   functions/api.func — весь сервер одним файлом (esbuild), відповідає на /api/* і /uploads/*
 *   config.json        — маршрути (SPA, API) і cron оновлення прайсів
 * Запуск: npm run vercel-build у корені (Vercel робить це сам за vercel.json).
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(server, '..');
const out = path.join(root, '.vercel', 'output');
const func = path.join(out, 'functions', 'api.func');
const step = (msg) => console.log(`\n▸ ${msg}`);

rmSync(out, { recursive: true, force: true });

step('Клієнт (Vite)');
execSync('npm run build', { cwd: path.join(root, 'client'), stdio: 'inherit' });
cpSync(path.join(root, 'client', 'dist'), path.join(out, 'static'), { recursive: true });
// Загальні схеми PartScope — статичні файли за тими самими адресами, що й локально
cpSync(path.join(server, 'src', 'seed', 'assets'), path.join(out, 'static', 'uploads', 'diagrams'), {
  recursive: true,
  filter: (f) => !f.endsWith('.svg') || path.basename(f).startsWith('demo-') || !path.extname(f),
});

step('Сервер (esbuild → одна функція)');
mkdirSync(func, { recursive: true });
await build({
  entryPoints: [path.join(server, 'src', 'vercel.ts')],
  outfile: path.join(func, 'index.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // pg-native — необов'язкова нативна збірка pg, не використовується
  external: ['pg-native'],
  legalComments: 'none',
  logLevel: 'warning',
  banner: {
    js: [
      // CommonJS-залежності всередині ESM-бандла
      "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
      "import { fileURLToPath as __fu } from 'node:url'; import { dirname as __dn } from 'node:path';",
      'const __filename = __fu(import.meta.url); const __dirname = __dn(__filename);',
      // Журнал міграцій лежить поруч із функцією
      "process.env.MIGRATIONS_DIR ||= __fu(new URL('./drizzle', import.meta.url));",
    ].join('\n'),
  },
});
cpSync(path.join(server, 'drizzle'), path.join(func, 'drizzle'), { recursive: true });
writeFileSync(
  path.join(func, '.vc-config.json'),
  JSON.stringify(
    // fra1 (Франкфурт) — найближчий до України й до бази Neon у Франкфурті; змінити: VERCEL_FUNCTION_REGION=…
    { runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 300, regions: [process.env.VERCEL_FUNCTION_REGION || 'fra1'] },
    null,
    2,
  ),
);

step('Маршрути й cron');
writeFileSync(
  path.join(out, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        // Зібрані файли клієнта (з хешем у назві) кешуються назавжди
        { src: '^/assets/(.*)$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
        { src: '^/api(?:/.*)?$', dest: '/api' },
        { handle: 'filesystem' },
        // Файли, збережені сервером локально (на Vercel завантаження йдуть у Blob і мають повні адреси)
        { src: '^/uploads/(.*)$', dest: '/api' },
        // SPA: усі інші адреси — index.html, маршрутизує React
        { src: '^/(.*)$', dest: '/index.html' },
      ],
      // Hobby-план дозволяє cron не частіше разу на добу; на Pro можна частіше (напр. «0 * * * *»)
      crons: [{ path: '/api/cron/feeds', schedule: process.env.FEED_CRON || '0 3 * * *' }],
    },
    null,
    2,
  ),
);

if (!existsSync(path.join(out, 'static', 'index.html'))) throw new Error('Немає static/index.html — клієнт не зібрався');
console.log(`\n✓ Готово: ${path.relative(root, out)}`);
