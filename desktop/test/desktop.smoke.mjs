// Teste do app desktop (Electron): cria o arquivo de dados, salva, fecha, reabre e confere.
// Rodar com tela virtual no Linux: xvfb-run -a node test/desktop.smoke.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const { _electron: electron } = createRequire(import.meta.url)('playwright');

const dir = mkdtempSync(path.join(tmpdir(), 'anot-desktop-'));
const userData = path.join(dir, 'userdata');
const arquivo = path.join(dir, 'meus tickets.json');
const raiz = path.resolve(new URL('..', import.meta.url).pathname);
const executablePath = createRequire(path.join(raiz, 'package.json'))('electron'); // binário instalado em desktop/node_modules
const abrir = () => electron.launch({ executablePath, args: ['--no-sandbox', raiz], env: { ...process.env, ANOTACOES_USERDATA: userData } });

let app = await abrir();
let w = await app.firstWindow();
const erros = []; w.on('pageerror', e => erros.push(e.message));
await w.locator('#banner').waitFor({ state: 'visible' });
assert.match(await w.locator('#banner').innerText(), /onde salvar/i);
assert.equal(await w.title(), 'Anotações de Tickets');
// substitui a janela nativa de "Salvar como" pelo caminho de teste
await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, arquivo);
await w.locator('#banner button', { hasText: 'Criar arquivo novo' }).click();
await w.locator('#banner').waitFor({ state: 'hidden' });
assert.match(await w.locator('#status-salvo').innerText(), /meus tickets\.json/);
// cria um ticket
await w.click('#btn-novo');
await w.fill('#dlg-ticket [name=numero]', '#4242');
await w.fill('#dlg-ticket [name=cliente]', 'Cartório Desktop');
await w.click('#dlg-ticket button[type=submit]');
await w.fill('#novo-andamento', 'Primeiro andamento');
await w.press('#novo-andamento', 'Control+Enter');
await w.waitForTimeout(800);
const salvo = JSON.parse(readFileSync(arquivo, 'utf8'));
assert.equal(salvo.tickets[0].numero, '4242');
assert.equal(salvo.tickets[0].andamentos[0].texto, 'Primeiro andamento');
assert.ok(!existsSync(arquivo + '.tmp'), 'sem arquivo temporário sobrando');
// notificações liberadas no app
assert.equal(await w.evaluate(() => Notification.permission), 'granted');
await app.close();

// alteração feita "por fora" no arquivo aparece ao reabrir (lê do disco, não só da cópia interna)
salvo.tickets[0].cliente = 'Alterado no arquivo'; salvo.salvoEm = new Date(Date.now() + 60000).toISOString();
writeFileSync(arquivo, JSON.stringify(salvo));
app = await abrir();
w = await app.firstWindow();
w.on('pageerror', e => erros.push(e.message));
await w.locator('#lista-tickets .ticket-item').first().waitFor();
assert.ok(await w.locator('#banner').isHidden(), 'arquivo lembrado, sem banner');
assert.match(await w.locator('#lista-tickets').innerText(), /Alterado no arquivo/);
// segunda instância não abre outra janela
const segunda = await abrir().catch(() => null);
if (segunda) { await new Promise(r => setTimeout(r, 1500)); assert.equal(segunda.windows().length, 0, 'segunda instância não abre janela'); await segunda.close().catch(() => {}); }
assert.equal(app.windows().length, 1);
await app.close();
assert.deepEqual(erros, []);
console.log('DESKTOP OK');
