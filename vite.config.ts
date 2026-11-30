import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const page = (p: string) => resolve(import.meta.dirname, p);

// The shop pages share one header, bag drawer and footer: <!--#name--> in a
// page is replaced with partials/name.html, in dev and in the build, so the
// header is in the HTML from the first paint (no flash, crawlable links).
const partials = (): Plugin => ({
  name: 'partials',
  // 'pre': runs before Vite reads the page's <link> and <script> tags, so the
  // stylesheet in the shared head partial is bundled in the build too
  transformIndexHtml: {
    order: 'pre',
    handler: html => html.replace(/<!--#([a-z-]+)-->/g, (_, name: string) => readFileSync(page(`partials/${name}.html`), 'utf8')),
  },
});

export default defineConfig({
  plugins: [react(), partials()],
  server: { port: 5180 },
  build: {
    rollupOptions: {
      input: {
        home: page('index.html'), shop: page('shop.html'), product: page('product.html'),
        checkout: page('checkout.html'), track: page('track.html'), app: page('app/index.html'),
      },
    },
  },
});
