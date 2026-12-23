// Copia o app (dist/index.html, gerado por ../build.mjs) para dentro do pacote desktop.
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync(new URL('./app/', import.meta.url), { recursive: true });
copyFileSync(new URL('../dist/index.html', import.meta.url), new URL('./app/index.html', import.meta.url));
console.log('desktop/app/index.html atualizado');
