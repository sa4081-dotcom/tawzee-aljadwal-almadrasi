import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Mirrors the production build into /docs for GitHub Pages (Branch: main, Folder: /docs)
      {
        name: 'sync-github-pages-docs',
        apply: 'build',
        transformIndexHtml(html: string): string {
          const withoutRootRedirect = html.replace(
            /\s*<script data-gh-root-redirect>[\s\S]*?<\/script>/g,
            '',
          );
          const trailingSlashGuard =
            '<script>(function(){if(location.hostname.endsWith("github.io")&&!location.pathname.endsWith("/")&&!location.pathname.endsWith(".html")){location.replace(location.pathname+"/"+location.search+location.hash);}})();</script>';
          return withoutRootRedirect.replace(
            '</head>',
            `    ${trailingSlashGuard}\n  </head>`,
          );
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const docsDir = path.resolve(__dirname, 'docs');
          if (!fs.existsSync(distDir)) {
            return;
          }
          fs.rmSync(docsDir, {recursive: true, force: true});
          fs.cpSync(distDir, docsDir, {recursive: true, force: true});
          fs.writeFileSync(path.join(docsDir, '.nojekyll'), '');
          const fallback404 = `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <title>توزيع الجدول المدرسي</title>
    <script>
      (function () {
        var p = location.pathname;
        var target = p.indexOf('/tawzee-aljadwal-almadrasi/docs') === 0
          ? '/tawzee-aljadwal-almadrasi/docs/'
          : p.indexOf('/tawzee-aljadwal-almadrasi') === 0
            ? '/tawzee-aljadwal-almadrasi/'
            : './';
        location.replace(target);
      })();
    </script>
  </head>
  <body></body>
</html>
`;
          fs.writeFileSync(path.join(docsDir, '404.html'), fallback404);
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
