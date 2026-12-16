// Gera dist/index.html: um único arquivo com CSS e JS embutidos.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const ler = (f) => readFileSync(new URL('./src/' + f, import.meta.url), 'utf8');
const modulo = (f) => ler(f)
  .replace(/^import .*?;\s*$/gm, '')
  .replace(/^export (?=(async )?function|const|let)/gm, '');

// model.js é importado como "M" em ui.js; expõe o mesmo nome no bundle.
const modelo = modulo('model.js');
const nomesModelo = [...modelo.matchAll(/^(?:async )?(?:function|const|let) (\w+)/gm)].map(m => m[1]);
const js = [
  '(() => {', '"use strict";',
  modelo,
  `const M = { ${nomesModelo.join(', ')} };`,
  modulo('storage.js'),
  modulo('lembretes.js'),
  modulo('ui.js'),
  modulo('main.js'),
  '})();',
].join('\n');

const html = ler('index.html')
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${ler('style.css')}</style>`)
  .replace('<script type="module" src="main.js"></script>', () => `<script>\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`);

mkdirSync(new URL('./dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('./dist/index.html', import.meta.url), html);
console.log('dist/index.html gerado (' + Math.round(html.length / 1024) + ' KB)');
