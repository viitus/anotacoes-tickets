import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarAvisador } from '../src/lembretes.js';

function fakeWin(perm = 'granted') {
  const criadas = [];
  class Notification {
    static permission = perm;
    static async requestPermission() { Notification.permission = 'granted'; return 'granted'; }
    constructor(titulo, opts) { this.titulo = titulo; this.opts = opts; criadas.push(this); }
    close() {}
  }
  return { Notification, focus() { this.focado = true; }, criadas };
}
const agora = new Date('2026-12-16T12:00:00Z');
const tk = (id, lembrete, extra = {}) => ({ id, numero: id, cliente: 'Cli', titulo: 'Tit', lembrete, andamentos: [], ...extra });
const passado = '2026-12-16T11:00:00.000Z', futuro = '2026-12-16T13:00:00.000Z';

test('título reflete vencidos', () => {
  const doc = { title: '' };
  const av = criarAvisador({ win: fakeWin(), doc, tituloBase: 'Anotações de Tickets', aoClicar() {} });
  assert.equal(av.verificar([tk('1', passado), tk('2', passado), tk('3', futuro)], agora), 2);
  assert.equal(doc.title, '(2) ⏰ Anotações de Tickets');
  assert.equal(av.verificar([tk('3', futuro)], agora), 0);
  assert.equal(doc.title, 'Anotações de Tickets');
});

test('notifica uma vez por lembrete; de novo se lembrete mudar; clique abre ticket', () => {
  const win = fakeWin(); const doc = { title: '' }; let aberto = null;
  const av = criarAvisador({ win, doc, tituloBase: 'X', aoClicar: id => { aberto = id; } });
  av.verificar([tk('1', passado)], agora);
  av.verificar([tk('1', passado)], agora);
  assert.equal(win.criadas.length, 1);
  assert.equal(win.criadas[0].titulo, '⏰ Retorno: #1');
  assert.equal(win.criadas[0].opts.body, 'Cli — Tit');
  win.criadas[0].onclick();
  assert.equal(aberto, '1'); assert.ok(win.focado);
  av.verificar([tk('1', '2026-12-16T11:30:00.000Z')], agora);
  assert.equal(win.criadas.length, 2);
});

test('sem Notification ou negada: sem erro, título funciona', async () => {
  for (const win of [{}, fakeWin('denied')]) {
    const doc = { title: '' };
    const av = criarAvisador({ win, doc, tituloBase: 'X', aoClicar() {} });
    assert.equal(av.verificar([tk('1', passado)], agora), 1);
    assert.equal(doc.title, '(1) ⏰ X');
    assert.equal(win.criadas?.length ?? 0, 0);
  }
  assert.equal(criarAvisador({ win: {}, doc: {}, tituloBase: 'X' }).permissao, 'indisponivel');
});

test('pedirPermissao', async () => {
  const win = fakeWin('default');
  const av = criarAvisador({ win, doc: { title: '' }, tituloBase: 'X', aoClicar() {} });
  assert.equal(av.permissao, 'default');
  assert.equal(await av.pedirPermissao(), 'granted');
  assert.equal(av.permissao, 'granted');
  assert.equal(await criarAvisador({ win: {}, doc: {}, tituloBase: 'X' }).pedirPermissao(), 'indisponivel');
});

test('lembretes vencidos antes de ativar notificações não disparam rajada depois', async () => {
  const win = fakeWin('default'); const doc = { title: '' };
  const av = criarAvisador({ win, doc, tituloBase: 'X', aoClicar() {} });
  av.verificar([tk('1', passado)], agora);
  await av.pedirPermissao();
  av.verificar([tk('1', passado)], agora);
  assert.equal(win.criadas.length, 1); // avisa o que está vencido uma vez ao ativar
  av.verificar([tk('1', passado)], agora);
  assert.equal(win.criadas.length, 1);
});

test('verificar com notificar:false atualiza título mas não notifica (aba somente leitura)', () => {
  const win = fakeWin(); const doc = { title: '' };
  const av = criarAvisador({ win, doc, tituloBase: 'X', aoClicar() {} });
  assert.equal(av.verificar([tk('1', passado)], agora, { notificar: false }), 1);
  assert.equal(doc.title, '(1) ⏰ X');
  assert.equal(win.criadas.length, 0);
});
