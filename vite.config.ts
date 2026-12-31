import { defineConfig } from 'vite';

// Relativne putanje: gotova igra radi i u podmapi na hostingu.
// Igra se ne učitava sama ponovno usred partije kad se promijeni kod; za novu verziju osvježi stranicu.
export default defineConfig({ base: './', server: { hmr: false, proxy: { '/api': { target: 'http://127.0.0.1:5310', ws: true, rewrite: p => p.replace(/^\/api/, '') } } } });
