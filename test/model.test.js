import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.js';

const t0 = new Date('2026-12-16T10:00:00');
const t1 = new Date('2026-12-16T11:00:00');
const t2 = new Date('2026-12-16T12:00:00');
const base = { numero: '100', cliente: 'João', titulo: 'Erro nota', modulo: 'Notas', urgencia: 'Média' };

test('constantes', () => {
  assert.deepEqual(M.MODULOS, ['Notas', 'Protesto', 'RTDPJ']);
  assert.deepEqual(M.URGENCIAS, ['Baixa', 'Média', 'Alta', 'Urgente']);
  assert.deepEqual(M.STATUS, ['Aberto', 'Retorno', 'Fechado']);
  assert.deepEqual(M.estadoVazio(), { versao: 1, tickets: [], mensagens: [] });
});

test('criarTicket: status Aberto, abertoEm, sem mutar', () => {
  const e0 = M.estadoVazio();
  const { estado, ticket } = M.criarTicket(e0, base, t0);
  assert.equal(ticket.status, 'Aberto');
  assert.equal(ticket.abertoEm, t0.toISOString());
  assert.deepEqual(ticket.andamentos, []);
  assert.ok(ticket.id);
  assert.equal(estado.tickets.length, 1);
  assert.equal(e0.tickets.length, 0);
});

test('criarTicket: número duplicado lança', () => {
  const { estado } = M.criarTicket(M.estadoVazio(), base, t0);
  assert.throws(() => M.criarTicket(estado, { ...base, numero: ' 100 ' }, t1), /Ticket já existe/);
});

test('criarTicket: número obrigatório', () => {
  assert.throws(() => M.criarTicket(M.estadoVazio(), { ...base, numero: '  ' }, t0), /número/i);
});

test('mudarStatus gera andamento automático', () => {
  let { estado, ticket } = M.criarTicket(M.estadoVazio(), base, t0);
  estado = M.mudarStatus(estado, ticket.id, 'Fechado', t1);
  const tk = estado.tickets[0];
  assert.equal(tk.status, 'Fechado');
  assert.equal(tk.andamentos[0].texto, 'Status: Aberto → Fechado');
  assert.equal(tk.andamentos[0].auto, true);
  assert.equal(tk.andamentos[0].em, t1.toISOString());
  // mesmo status não gera andamento
  assert.equal(M.mudarStatus(estado, ticket.id, 'Fechado', t2).tickets[0].andamentos.length, 1);
  assert.throws(() => M.mudarStatus(estado, ticket.id, 'Xyz', t2));
});

test('addAndamento no topo; vazio ignorado; editar e remover', () => {
  let { estado, ticket } = M.criarTicket(M.estadoVazio(), base, t0);
  estado = M.addAndamento(estado, ticket.id, 'primeiro', t1);
  estado = M.addAndamento(estado, ticket.id, 'segundo', t2);
  estado = M.addAndamento(estado, ticket.id, '   ', t2);
  let a = estado.tickets[0].andamentos;
  assert.deepEqual(a.map(x => x.texto), ['segundo', 'primeiro']);
  estado = M.editarAndamento(estado, ticket.id, a[1].id, 'primeiro editado');
  assert.equal(estado.tickets[0].andamentos[1].texto, 'primeiro editado');
  estado = M.removerAndamento(estado, ticket.id, a[0].id);
  assert.deepEqual(estado.tickets[0].andamentos.map(x => x.texto), ['primeiro editado']);
});

test('atualizarTicket e removerTicket', () => {
  let { estado, ticket } = M.criarTicket(M.estadoVazio(), base, t0);
  estado = M.atualizarTicket(estado, ticket.id, { cliente: 'Maria', urgencia: 'Alta' });
  assert.equal(estado.tickets[0].cliente, 'Maria');
  assert.equal(estado.tickets[0].urgencia, 'Alta');
  estado = M.removerTicket(estado, ticket.id);
  assert.equal(estado.tickets.length, 0);
});

test('atualizarTicket rejeita número duplicado de outro ticket', () => {
  let { estado } = M.criarTicket(M.estadoVazio(), base, t0);
  let r = M.criarTicket(estado, { ...base, numero: '200' }, t0);
  assert.throws(() => M.atualizarTicket(r.estado, r.ticket.id, { numero: '100' }), /Ticket já existe/);
});

test('normalizar remove acentos e caixa', () => {
  assert.equal(M.normalizar('João PROTÉSTO'), 'joao protesto');
  assert.equal(M.normalizar(undefined), '');
});

function cenario() {
  let e = M.estadoVazio(), r;
  r = M.criarTicket(e, { ...base, numero: '1', urgencia: 'Baixa', modulo: 'Notas', cliente: 'Ana' }, t0); e = r.estado; const a = r.ticket;
  r = M.criarTicket(e, { ...base, numero: '2', urgencia: 'Urgente', modulo: 'Protesto', cliente: 'João' }, t0); e = r.estado; const b = r.ticket;
  r = M.criarTicket(e, { ...base, numero: '3', urgencia: 'Alta', modulo: 'RTDPJ', cliente: 'Caio' }, t0); e = r.estado; const c = r.ticket;
  r = M.criarTicket(e, { ...base, numero: '4', urgencia: 'Alta', modulo: 'Notas', cliente: 'Dora' }, t0); e = r.estado; const d = r.ticket;
  e = M.addAndamento(e, d.id, 'troca de servidor agendada', t2);
  e = M.mudarStatus(e, a.id, 'Fechado', t1);
  return { e, a, b, c, d };
}

test('filtrar: ordem por urgência e depois mais recente', () => {
  const { e } = cenario();
  assert.deepEqual(M.filtrar(e.tickets, {}).map(t => t.numero), ['2', '4', '3', '1']);
});

test('filtrar por status, módulo, urgência', () => {
  const { e } = cenario();
  assert.deepEqual(M.filtrar(e.tickets, { status: 'Fechado' }).map(t => t.numero), ['1']);
  assert.deepEqual(M.filtrar(e.tickets, { modulo: 'Notas' }).map(t => t.numero), ['4', '1']);
  assert.deepEqual(M.filtrar(e.tickets, { urgencia: 'Alta' }).map(t => t.numero), ['4', '3']);
});

test('filtrar: busca sem acento em cliente e andamentos', () => {
  const { e } = cenario();
  assert.deepEqual(M.filtrar(e.tickets, { busca: 'joao' }).map(t => t.numero), ['2']);
  assert.deepEqual(M.filtrar(e.tickets, { busca: 'SERVIDOR' }).map(t => t.numero), ['4']);
  assert.deepEqual(M.filtrar(e.tickets, { busca: '3' }).map(t => t.numero), ['3']);
});

test('ultimaAtividade', () => {
  const { e, d, b } = cenario();
  assert.equal(M.ultimaAtividade(e.tickets.find(t => t.id === d.id)), t2.toISOString());
  assert.equal(M.ultimaAtividade(e.tickets.find(t => t.id === b.id)), t0.toISOString());
});

test('mensagens CRUD', () => {
  let e = M.estadoVazio();
  let r = M.criarMensagem(e, { titulo: 'Retificação', texto: 'Passo 1...' });
  e = r.estado;
  assert.equal(e.mensagens[0].titulo, 'Retificação');
  e = M.atualizarMensagem(e, r.mensagem.id, { texto: 'Passo 2' });
  assert.equal(e.mensagens[0].texto, 'Passo 2');
  e = M.removerMensagem(e, r.mensagem.id);
  assert.equal(e.mensagens.length, 0);
  assert.throws(() => M.criarMensagem(e, { titulo: ' ', texto: 'x' }), /título/i);
});

test('validarEstado', () => {
  assert.throws(() => M.validarEstado({}));
  assert.throws(() => M.validarEstado({ versao: 1 }));
  assert.throws(() => M.validarEstado(null));
  assert.throws(() => M.validarEstado({ versao: 1, tickets: [{}], mensagens: [] }));
  const ok = { versao: 1, tickets: [], mensagens: [] };
  assert.deepEqual(M.validarEstado(ok), ok);
});

test('I4: validarEstado normaliza campos ausentes e filtrar não quebra', () => {
  const e = M.validarEstado({ versao: 1, tickets: [
    { id: 'a', numero: '1', andamentos: [] },
    { id: 'b', numero: '2', andamentos: [{ id: 'x', texto: 'oi' }, { lixo: true }], urgencia: 'Zzz' },
  ], mensagens: [{ id: 'm', titulo: 'T' }] });
  const b = e.tickets[1];
  assert.equal(b.status, 'Aberto');
  assert.equal(b.urgencia, 'Média');
  assert.equal(b.modulo, 'Notas');
  assert.equal(typeof b.abertoEm, 'string');
  assert.equal(b.andamentos.length, 1);
  assert.equal(typeof b.andamentos[0].em, 'string');
  assert.equal(e.mensagens[0].texto, '');
  assert.equal(M.filtrar(e.tickets, {}).length, 2);
  assert.throws(() => M.validarEstado({ versao: 1, tickets: [{ id: 'a', numero: 1 }], mensagens: [] }));
});

test('número com # é o mesmo ticket', () => {
  let { estado, ticket } = M.criarTicket(M.estadoVazio(), { ...base, numero: ' #48213 ' }, t0);
  assert.equal(ticket.numero, '48213');
  assert.throws(() => M.criarTicket(estado, { ...base, numero: '48213' }, t1), /Ticket já existe/);
  assert.throws(() => M.criarTicket(estado, { ...base, numero: '##48213' }, t1), /Ticket já existe/);
  const r = M.criarTicket(estado, { ...base, numero: '500' }, t1);
  assert.throws(() => M.atualizarTicket(r.estado, r.ticket.id, { numero: '#48213' }), /Ticket já existe/);
  estado = M.atualizarTicket(r.estado, r.ticket.id, { numero: '#501' });
  assert.equal(estado.tickets[1].numero, '501');
  assert.throws(() => M.criarTicket(estado, { ...base, numero: '#' }, t1), /número/i);
});

test('busca com # encontra o ticket', () => {
  const { estado } = M.criarTicket(M.estadoVazio(), { ...base, numero: '48213' }, t0);
  assert.equal(M.filtrar(estado.tickets, { busca: '#48213' }).length, 1);
});

test('dados antigos com # no número são normalizados ao carregar', () => {
  const e = M.validarEstado({ versao: 1, tickets: [{ id: 'a', numero: '#77', andamentos: [] }], mensagens: [] });
  assert.equal(e.tickets[0].numero, '77');
});

// ---- Lembretes, resumo e ordem ----
const D = (s) => new Date(s); // horário local
const iso = (s) => new Date(s).toISOString();

test('atalhoLembrete', () => {
  assert.equal(M.atalhoLembrete('hoje17', D('2026-12-16T10:00')).getTime(), D('2026-12-16T17:00').getTime());
  assert.equal(M.atalhoLembrete('hoje17', D('2026-12-16T18:00')).getTime(), D('2026-12-16T19:00').getTime());
  assert.equal(M.atalhoLembrete('amanha9', D('2026-12-16T18:00')).getTime(), D('2026-12-17T09:00').getTime());
  assert.equal(M.atalhoLembrete('amanha9', D('2026-12-18T10:00')).getTime(), D('2026-12-21T09:00').getTime()); // sexta → segunda
  assert.equal(M.atalhoLembrete('mais2', D('2026-12-17T10:00')).getTime(), D('2026-12-21T09:00').getTime()); // quinta → segunda
  assert.equal(M.atalhoLembrete('mais2', D('2026-12-14T10:00')).getTime(), D('2026-12-16T09:00').getTime()); // segunda → quarta
  assert.throws(() => M.atalhoLembrete('xyz', D('2026-12-16T10:00')));
});

test('definirLembrete, situacaoLembrete e Fechado limpa', () => {
  let { estado, ticket } = M.criarTicket(M.estadoVazio(), base, t0);
  assert.equal(M.situacaoLembrete(estado.tickets[0], D('2026-12-16T12:00')), null);
  estado = M.definirLembrete(estado, ticket.id, iso('2026-12-16T15:00'));
  const tk = () => estado.tickets[0];
  assert.equal(M.situacaoLembrete(tk(), D('2026-12-16T16:00')), 'vencido');
  assert.equal(M.situacaoLembrete(tk(), D('2026-12-16T12:00')), 'hoje');
  assert.equal(M.situacaoLembrete(tk(), D('2026-12-15T12:00')), 'futuro');
  assert.throws(() => M.definirLembrete(estado, ticket.id, 'abc'), /Data inválida/);
  estado = M.mudarStatus(estado, ticket.id, 'Retorno', t1);
  assert.ok(tk().lembrete);
  estado = M.mudarStatus(estado, ticket.id, 'Fechado', t2);
  assert.equal(tk().lembrete, null);
  estado = M.definirLembrete(estado, ticket.id, iso('2026-12-20T09:00'));
  estado = M.definirLembrete(estado, ticket.id, null);
  assert.equal(tk().lembrete, null);
});

test('filtrar: vencidos primeiro e filtro vencidos', () => {
  let e = M.estadoVazio(), r;
  r = M.criarTicket(e, { ...base, numero: '1', urgencia: 'Urgente' }, t0); e = r.estado;
  r = M.criarTicket(e, { ...base, numero: '2', urgencia: 'Baixa' }, t0); e = M.definirLembrete(r.estado, r.ticket.id, iso('2026-12-16T09:00'));
  r = M.criarTicket(e, { ...base, numero: '3', urgencia: 'Baixa' }, t0); e = M.definirLembrete(r.estado, r.ticket.id, iso('2026-12-16T08:00'));
  r = M.criarTicket(e, { ...base, numero: '4', urgencia: 'Média' }, t0); e = M.definirLembrete(r.estado, r.ticket.id, iso('2026-12-17T08:00'));
  const agora = D('2026-12-16T12:00');
  assert.deepEqual(M.filtrar(e.tickets, {}, agora).map(t => t.numero), ['3', '2', '1', '4']);
  assert.deepEqual(M.filtrar(e.tickets, { vencidos: true }, agora).map(t => t.numero), ['3', '2']);
});

test('ordenarAndamentos e resumoTicket', () => {
  let { estado, ticket } = M.criarTicket(M.estadoVazio(), { numero: '48213', cliente: 'Cartório X', titulo: 'Erro ao emitir nota', modulo: 'Notas', urgencia: 'Urgente' }, D('2026-12-16T14:30'));
  estado = M.addAndamento(estado, ticket.id, 'Enviei log para o N2', D('2026-12-16T14:35'));
  estado = M.mudarStatus(estado, ticket.id, 'Retorno', D('2026-12-16T16:10'));
  const tk = estado.tickets[0];
  assert.deepEqual(M.ordenarAndamentos(tk.andamentos, 'antigos').map(a => a.texto)[0], 'Enviei log para o N2');
  assert.deepEqual(M.ordenarAndamentos(tk.andamentos, 'recentes').map(a => a.texto)[0], 'Status: Aberto → Retorno');
  assert.equal(M.resumoTicket(tk, 'antigos'), [
    'Ticket #48213 — Erro ao emitir nota',
    'Cliente: Cartório X | Módulo: Notas | Urgência: Urgente | Status: Retorno',
    'Aberto em: 16/12/2026 14:30',
    '',
    'Histórico:',
    '16/12/2026 14:35 - Enviei log para o N2',
    '16/12/2026 16:10 - Status: Aberto → Retorno',
  ].join('\n'));
  assert.match(M.resumoTicket(tk, 'recentes'), /Histórico:\n16\/12\/2026 16:10/);
  const semCliente = M.resumoTicket({ ...tk, cliente: '', titulo: '', andamentos: [], lembrete: iso('2026-12-17T09:00') }, 'antigos');
  assert.ok(!semCliente.includes('Cliente:'));
  assert.match(semCliente, /^Ticket #48213\n/);
  assert.match(semCliente, /Lembrete: 17\/12\/2026 09:00/);
  assert.match(semCliente, /Histórico:\n\(sem andamentos\)/);
});

test('validarEstado: lembrete inválido vira null', () => {
  const e = M.validarEstado({ versao: 1, tickets: [
    { id: 'a', numero: '1', andamentos: [], lembrete: 'x' },
    { id: 'b', numero: '2', andamentos: [], lembrete: '2026-12-17T09:00:00.000Z' },
    { id: 'c', numero: '3', andamentos: [] },
  ], mensagens: [] });
  assert.deepEqual(e.tickets.map(t => t.lembrete), [null, '2026-12-17T09:00:00.000Z', null]);
});

test('validarEstado converte urgência antiga "Crítica" para "Urgente"', () => {
  const e = M.validarEstado({ versao: 1, tickets: [{ id: 'a', numero: '1', urgencia: 'Crítica' }], mensagens: [] });
  assert.equal(e.tickets[0].urgencia, 'Urgente');
});

test('validarEstado converte status antigo "Retorno ao cliente" para "Retorno"', () => {
  const e = M.validarEstado({ versao: 1, tickets: [{ id: 'a', numero: '1', status: 'Retorno ao cliente' }], mensagens: [] });
  assert.equal(e.tickets[0].status, 'Retorno');
});
