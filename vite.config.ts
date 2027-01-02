import { defineConfig } from 'vite';
import { version } from './package.json';

// Relativne putanje: gotova igra radi i u podmapi na hostingu.
// Igra se ne učitava sama ponovno usred partije kad se promijeni kod; za novu verziju osvježi stranicu.
// Broj verzije stoji već na zaslonu učitavanja, prije nego što se igra učita.
export default defineConfig({ base: './', plugins: [{ name: 'verzija', transformIndexHtml: html => html.replaceAll('%VERZIJA%', version) }], server: { hmr: false, proxy: { '/api': { target: 'http://127.0.0.1:5310', ws: true, rewrite: p => p.replace(/^\/api/, '') } } } });
