import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarStorage } from '../src/storage.js';
import { estadoVazio } from '../src/model.js';

function fakeLocal() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m };
}
function fakeHandle(conteudo = '', perm = 'granted') {
  const h = {
    name: 'tickets.json', conteudo, perm, escritas: 0,
    async queryPermission() { return h.perm; },
    async requestPermission() { return h.perm; },
    async getFile() { return { text: async () => h.conteudo }; },
    async createWritable() { let buf = ''; return { write: async s => { buf += s; }, close: async () => { h.conteudo = buf; h.escritas++; } }; },
  };
  return h;
}
function fakeIdb(h = null) { let v = h; return { get: async () => v, set: async x => { v = x; } }; }
const estado = (n) => ({ ...estadoVazio(), tickets: [{ id: 'a', numero: String(n), andamentos: [] }] });

test('sem File System Access: modo local, carrega vazio e salva no localStorage', async () => {
  const win = { localStorage: fakeLocal() };
  const s = criarStorage({ win, idb: fakeIdb() });
  assert.equal(s.modo, 'local');
  assert.deepEqual((await s.carregar()).tickets, []);
  assert.equal(s.situacao, 'local');
  await s.salvar(estado(1));
  const s2 = criarStorage({ win, idb: fakeIdb() });
  assert.equal((await s2.carregar()).tickets[0].numero, '1');
});

test('modo arquivo sem arquivo escolhido: situacao sem-arquivo', async () => {
  const win = { localStorage: fakeLocal(), showSaveFilePicker() {} };
  const s = criarStorage({ win, idb: fakeIdb() });
  assert.equal(s.modo, 'arquivo');
  await s.carregar();
  assert.equal(s.situacao, 'sem-arquivo');
});

test('criarArquivo grava estado e salvar atualiza arquivo e espelho local', async () => {
  const h = fakeHandle();
  const idb = fakeIdb();
  const win = { localStorage: fakeLocal(), showSaveFilePicker: async () => h };
  const s = criarStorage({ win, idb });
  await s.carregar();
  await s.criarArquivo(estado(1));
  assert.equal(s.situacao, 'arquivo');
  assert.equal(JSON.parse(h.conteudo).tickets[0].numero, '1');
  assert.equal(await idb.get(), h);
  await s.salvar(estado(2));
  assert.equal(JSON.parse(h.conteudo).tickets[0].numero, '2');
  assert.equal(JSON.parse(win.localStorage.getItem('tickets-app')).tickets[0].numero, '2');
});

test('reabre arquivo lembrado com permissão concedida', async () => {
  const h = fakeHandle(JSON.stringify({ ...estado(7), salvoEm: '2026-12-16T10:00:00.000Z' }));
  const win = { localStorage: fakeLocal(), showSaveFilePicker() {} };
  const s = criarStorage({ win, idb: fakeIdb(h) });
  assert.equal((await s.carregar()).tickets[0].numero, '7');
  assert.equal(s.situacao, 'arquivo');
});

test('permissão pendente: usa cópia local, não grava no arquivo, reconectar resolve', async () => {
  const h = fakeHandle(JSON.stringify({ ...estado(1), salvoEm: '2020-01-01T10:00:00.000Z' }), 'prompt');
  const win = { localStorage: fakeLocal(), showSaveFilePicker() {} };
  win.localStorage.setItem('tickets-app', JSON.stringify({ ...estado(5), salvoEm: '2020-01-01T09:00:00.000Z' }));
  const s = criarStorage({ win, idb: fakeIdb(h) });
  assert.equal((await s.carregar()).tickets[0].numero, '5');
  assert.equal(s.situacao, 'precisa-permissao');
  await s.salvar(estado(6));
  assert.equal(h.escritas, 0);
  assert.equal(JSON.parse(win.localStorage.getItem('tickets-app')).tickets[0].numero, '6');
  h.perm = 'granted';
  // local (6) foi salvo depois do arquivo (1): fica o mais recente e é gravado no arquivo
  const r = await s.reconectar();
  assert.equal(r.tickets[0].numero, '6');
  assert.equal(s.situacao, 'arquivo');
  assert.equal(JSON.parse(h.conteudo).tickets[0].numero, '6');
});

test('permissão negada no reconectar: continua local', async () => {
  const h = fakeHandle('', 'denied');
  const win = { localStorage: fakeLocal(), showSaveFilePicker() {} };
  const s = criarStorage({ win, idb: fakeIdb(h) });
  await s.carregar();
  assert.equal(await s.reconectar(), null);
  assert.equal(s.situacao, 'precisa-permissao');
});

test('importar JSON inválido rejeita; válido retorna estado', async () => {
  const s = criarStorage({ win: { localStorage: fakeLocal() }, idb: fakeIdb() });
  const arq = (t) => ({ text: async () => t });
  await assert.rejects(s.importar(arq('não é json')), /inválido/i);
  await assert.rejects(s.importar(arq('{"foo":1}')), /inválido/i);
  const ok = await s.importar(arq(JSON.stringify(estado(3))));
  assert.equal(ok.tickets[0].numero, '3');
});

test('localStorage corrompido não quebra o carregar', async () => {
  const win = { localStorage: fakeLocal() };
  win.localStorage.setItem('tickets-app', '{lixo');
  const s = criarStorage({ win, idb: fakeIdb() });
  assert.deepEqual((await s.carregar()).tickets, []);
});

test('C1: arquivo ilegível na abertura usa cópia local e NÃO grava no arquivo', async () => {
  for (const quebra of ['getFile', 'json']) {
    const h = fakeHandle('{lixo');
    if (quebra === 'getFile') h.getFile = async () => { throw new Error('NotFoundError'); };
    const win = { localStorage: fakeLocal(), showSaveFilePicker() {} };
    win.localStorage.setItem('tickets-app', JSON.stringify(estado(9)));
    const s = criarStorage({ win, idb: fakeIdb(h) });
    const r = await s.carregar();
    assert.equal(r.tickets[0].numero, '9');
    assert.equal(s.situacao, 'erro-arquivo');
    assert.ok(s.erroArquivo);
    await s.salvar(estado(10));
    assert.equal(h.escritas, 0);
  }
});

test('I1: salvar durante abrirArquivo não escreve no arquivo novo', async () => {
  const a = fakeHandle(JSON.stringify(estado(1)));
  const b = fakeHandle(JSON.stringify(estado(2)));
  let liberar;
  b.requestPermission = () => new Promise(ok => { liberar = () => ok('granted'); });
  const win = { localStorage: fakeLocal(), showSaveFilePicker() {}, showOpenFilePicker: async () => [b] };
  const s = criarStorage({ win, idb: fakeIdb(a) });
  await s.carregar();
  const p = s.abrirArquivo();
  await new Promise(r => setTimeout(r, 0));
  await s.salvar(estado(99));
  liberar();
  const r = await p;
  assert.equal(b.escritas, 0);
  assert.equal(r.tickets[0].numero, '2');
});

test('I3: salvarLocal é síncrono e falha local não impede gravar arquivo', async () => {
  const h = fakeHandle(JSON.stringify(estado(1)));
  const win = { localStorage: fakeLocal(), showSaveFilePicker() {} };
  const s = criarStorage({ win, idb: fakeIdb(h) });
  await s.carregar();
  const dados = s.salvarLocal(estado(3));
  assert.equal(JSON.parse(win.localStorage.getItem('tickets-app')).tickets[0].numero, '3');
  win.localStorage.setItem = () => { throw new Error('QuotaExceeded'); };
  assert.throws(() => s.salvarLocal(estado(4)), /Quota/);
  await s.salvarArquivo({ ...dados, tickets: estado(4).tickets });
  assert.equal(JSON.parse(h.conteudo).tickets[0].numero, '4');
  await s.salvar(estado(5)); // salvar completo também grava arquivo mesmo com local falhando
  assert.equal(JSON.parse(h.conteudo).tickets[0].numero, '5');
});

test('fsApi: usa os seletores de arquivo fornecidos (app desktop) em vez dos do navegador', async () => {
  const h = fakeHandle(JSON.stringify(estado(5)));
  const fsApi = { showSaveFilePicker: async () => h, showOpenFilePicker: async () => [h] };
  const win = { localStorage: fakeLocal() }; // sem API no "navegador"
  const s = criarStorage({ win, fsApi, idb: fakeIdb() });
  assert.equal(s.modo, 'arquivo');
  await s.carregar();
  assert.equal(s.situacao, 'sem-arquivo');
  const e = await s.abrirArquivo();
  assert.equal(e.tickets[0].numero, '5');
  assert.equal(s.situacao, 'arquivo');
});
