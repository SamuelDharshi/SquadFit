/**
 * Assembles the static site for Vercel in web/out: the landing pages at / and the
 * exported Expo web app at /app. Run after `npx expo export --platform web`.
 *
 *   node web/build-vercel.mjs && npx vercel deploy web/out --prod
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}web/out`;
if (!existsSync(`${root}app/dist/index.html`)) {
  throw new Error('Build the app first: cd app && npx expo export --platform web');
}

// Keep the Vercel project link between builds.
mkdirSync(out, { recursive: true });
for (const name of ['app', 'brand', 'fonts', 'img', 'video']) {
  rmSync(`${out}/${name}`, { recursive: true, force: true });
}
cpSync(`${root}landing`, out, { recursive: true });
cpSync(`${root}app/dist`, `${out}/app`, { recursive: true });
// Vercel never uploads folders called node_modules, and Expo puts fonts in one.
renameSync(`${out}/app/assets/node_modules`, `${out}/app/assets/vendor`);
for (const file of readdirSync(`${out}/app`, { recursive: true })) {
  if (!/[.](js|html|css|json)$/.test(file)) continue;
  const path = `${out}/app/${file}`;
  const text = readFileSync(path, 'utf8');
  if (text.includes('assets/node_modules')) {
    writeFileSync(path, text.replaceAll('assets/node_modules', 'assets/vendor'));
  }
}
writeFileSync(
  `${out}/vercel.json`,
  `${JSON.stringify(
    {
      cleanUrls: true,
      // App screens are client-side routes.
      rewrites: [{ source: '/app/:path*', destination: '/app' }],
      headers: [
        {
          source: '/(.*)',
          headers: [{ key: 'Permissions-Policy', value: 'camera=(self)' }],
        },
      ],
    },
    null,
    2,
  )}\n`,
);
console.log(`Ready in ${out}`);
