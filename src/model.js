// Lógica de dados pura e imutável. Sem acesso a DOM ou armazenamento.

export const MODULOS = ['Notas', 'Protesto', 'RTDPJ'];
export const URGENCIAS = ['Baixa', 'Média', 'Alta', 'Urgente'];
export const STATUS = ['Aberto', 'Retorno', 'Fechado'];

export function estadoVazio() {
  return { versao: 1, tickets: [], mensagens: [] };
}

let contador = 0;
export function novoId() {
  return Date.now().toString(36) + '-' + (contador++).toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

const limpar = (s) => String(s ?? '').trim();
// "#48213", " 48213 " e "48213" são o mesmo ticket.
export const limparNumero = (s) => limpar(s).replace(/^#+\s*/, '');

function garantirNumeroUnico(estado, numero, ignorarId) {
  if (!numero) throw new Error('Informe o número do ticket');
  if (estado.tickets.some(t => t.id !== ignorarId && t.numero === numero)) {
    throw new Error('Ticket já existe: #' + numero);
  }
}

function mapTicket(estado, id, fn) {
  if (!estado.tickets.some(t => t.id === id)) throw new Error('Ticket não encontrado');
  return { ...estado, tickets: estado.tickets.map(t => (t.id === id ? fn(t) : t)) };
}

export function criarTicket(estado, dados, agora = new Date()) {
  const numero = limparNumero(dados.numero);
  garantirNumeroUnico(estado, numero);
  const ticket = {
    id: novoId(),
    numero,
    cliente: limpar(dados.cliente),
    titulo: limpar(dados.titulo),
    modulo: MODULOS.includes(dados.modulo) ? dados.modulo : MODULOS[0],
    urgencia: URGENCIAS.includes(dados.urgencia) ? dados.urgencia : 'Média',
    status: 'Aberto',
    abertoEm: agora.toISOString(),
    lembrete: null,
    andamentos: [],
  };
  return { estado: { ...estado, tickets: [...estado.tickets, ticket] }, ticket };
}

export function atualizarTicket(estado, id, campos) {
  const c = { ...campos };
  delete c.id; delete c.andamentos; delete c.status; delete c.lembrete;
  if ('numero' in c) {
    c.numero = limparNumero(c.numero);
    garantirNumeroUnico(estado, c.numero, id);
  }
  for (const k of ['cliente', 'titulo']) if (k in c) c[k] = limpar(c[k]);
  if ('modulo' in c && !MODULOS.includes(c.modulo)) throw new Error('Módulo inválido');
  if ('urgencia' in c && !URGENCIAS.includes(c.urgencia)) throw new Error('Urgência inválida');
  return mapTicket(estado, id, t => ({ ...t, ...c }));
}

export function mudarStatus(estado, id, novoStatus, agora = new Date()) {
  if (!STATUS.includes(novoStatus)) throw new Error('Status inválido');
  return mapTicket(estado, id, t => {
    if (t.status === novoStatus) return t;
    const and = { id: novoId(), em: agora.toISOString(), texto: `Status: ${t.status} → ${novoStatus}`, auto: true };
    const lembrete = novoStatus === 'Fechado' ? null : (t.lembrete ?? null);
    return { ...t, status: novoStatus, lembrete, andamentos: [and, ...t.andamentos] };
  });
}

export function addAndamento(estado, id, texto, agora = new Date()) {
  const txt = String(texto ?? '').trim();
  if (!txt) return estado;
  return mapTicket(estado, id, t => ({
    ...t,
    andamentos: [{ id: novoId(), em: agora.toISOString(), texto: txt }, ...t.andamentos],
  }));
}

export function editarAndamento(estado, ticketId, andId, texto) {
  const txt = String(texto ?? '').trim();
  if (!txt) return estado;
  return mapTicket(estado, ticketId, t => ({
    ...t,
    andamentos: t.andamentos.map(a => (a.id === andId ? { ...a, texto: txt } : a)),
  }));
}

export function removerAndamento(estado, ticketId, andId) {
  return mapTicket(estado, ticketId, t => ({ ...t, andamentos: t.andamentos.filter(a => a.id !== andId) }));
}

export function removerTicket(estado, id) {
  return { ...estado, tickets: estado.tickets.filter(t => t.id !== id) };
}

export function normalizar(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function ultimaAtividade(ticket) {
  return ticket.andamentos.reduce((max, a) => (a.em > max ? a.em : max), ticket.abertoEm);
}

// ---- Lembretes ----
const ehDataValida = (v) => typeof v === 'string' && !isNaN(Date.parse(v));

export function definirLembrete(estado, id, iso) {
  if (iso != null && !ehDataValida(iso)) throw new Error('Data inválida');
  return mapTicket(estado, id, t => ({ ...t, lembrete: iso == null ? null : new Date(iso).toISOString() }));
}

const ehUtil = (d) => d.getDay() !== 0 && d.getDay() !== 6;
function somarDiasUteis(agora, n) {
  const d = new Date(agora);
  d.setHours(9, 0, 0, 0);
  while (n > 0) { d.setDate(d.getDate() + 1); if (ehUtil(d)) n--; }
  return d;
}

export function atalhoLembrete(tipo, agora = new Date()) {
  if (tipo === 'hoje17') {
    const d = new Date(agora); d.setHours(17, 0, 0, 0);
    return d > agora ? d : new Date(agora.getTime() + 60 * 60 * 1000);
  }
  if (tipo === 'amanha9') return somarDiasUteis(agora, 1);
  if (tipo === 'mais2') return somarDiasUteis(agora, 2);
  throw new Error('Atalho desconhecido: ' + tipo);
}

export function situacaoLembrete(ticket, agora = new Date()) {
  if (!ticket.lembrete) return null;
  const d = new Date(ticket.lembrete);
  if (d <= agora) return 'vencido';
  return d.toDateString() === agora.toDateString() ? 'hoje' : 'futuro';
}

// ---- Histórico e resumo ----
const pad2 = (n) => String(n).padStart(2, '0');
export function fmtData(iso) {
  const d = new Date(iso);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function ordenarAndamentos(andamentos, ordem = 'recentes') {
  const lista = [...andamentos].sort((a, b) => a.em.localeCompare(b.em));
  return ordem === 'antigos' ? lista : lista.reverse();
}

export function resumoTicket(t, ordem = 'recentes') {
  const info = [
    t.cliente && `Cliente: ${t.cliente}`,
    `Módulo: ${t.modulo}`, `Urgência: ${t.urgencia}`, `Status: ${t.status}`,
  ].filter(Boolean).join(' | ');
  const linhas = [
    `Ticket #${t.numero}` + (t.titulo ? ` — ${t.titulo}` : ''),
    info,
    `Aberto em: ${fmtData(t.abertoEm)}`,
  ];
  if (t.lembrete) linhas.push(`Lembrete: ${fmtData(t.lembrete)}`);
  linhas.push('', 'Histórico:');
  const ands = ordenarAndamentos(t.andamentos, ordem);
  if (!ands.length) linhas.push('(sem andamentos)');
  for (const a of ands) linhas.push(`${fmtData(a.em)} - ${a.texto}`);
  return linhas.join('\n');
}

export function filtrar(tickets, { status, modulo, urgencia, busca, vencidos } = {}, agora = new Date()) {
  const termos = normalizar(busca).split(/\s+/).map(x => x.replace(/^#+/, '')).filter(Boolean);
  return tickets
    .filter(t => !status || t.status === status)
    .filter(t => !modulo || t.modulo === modulo)
    .filter(t => !urgencia || t.urgencia === urgencia)
    .filter(t => !vencidos || situacaoLembrete(t, agora) === 'vencido')
    .filter(t => {
      if (!termos.length) return true;
      const alvo = normalizar([t.numero, t.cliente, t.titulo, t.modulo, ...t.andamentos.map(a => a.texto)].join(' '));
      return termos.every(x => alvo.includes(x));
    })
    .sort((a, b) =>
      (situacaoLembrete(b, agora) === 'vencido') - (situacaoLembrete(a, agora) === 'vencido') ||
      (situacaoLembrete(a, agora) === 'vencido' ? a.lembrete.localeCompare(b.lembrete) : 0) ||
      URGENCIAS.indexOf(b.urgencia) - URGENCIAS.indexOf(a.urgencia) ||
      ultimaAtividade(b).localeCompare(ultimaAtividade(a)));
}

export function criarMensagem(estado, { titulo, texto }) {
  const t = limpar(titulo);
  if (!t) throw new Error('Informe o título da mensagem');
  const mensagem = { id: novoId(), titulo: t, texto: String(texto ?? '') };
  return { estado: { ...estado, mensagens: [...estado.mensagens, mensagem] }, mensagem };
}

export function atualizarMensagem(estado, id, campos) {
  const c = {};
  if ('titulo' in campos) {
    c.titulo = limpar(campos.titulo);
    if (!c.titulo) throw new Error('Informe o título da mensagem');
  }
  if ('texto' in campos) c.texto = String(campos.texto ?? '');
  return { ...estado, mensagens: estado.mensagens.map(m => (m.id === id ? { ...m, ...c } : m)) };
}

export function removerMensagem(estado, id) {
  return { ...estado, mensagens: estado.mensagens.filter(m => m.id !== id) };
}

export function validarEstado(obj) {
  const erro = (m) => { throw new Error('Arquivo de dados inválido: ' + m); };
  if (!obj || typeof obj !== 'object') erro('não é um objeto');
  if (obj.versao !== 1) erro('versão desconhecida');
  if (!Array.isArray(obj.tickets) || !Array.isArray(obj.mensagens)) erro('listas ausentes');
  const ehData = (v) => typeof v === 'string' && !isNaN(Date.parse(v));
  const tickets = obj.tickets.map(t => {
    if (!t || typeof t.id !== 'string' || typeof t.numero !== 'string') erro('ticket malformado');
    const ands = (Array.isArray(t.andamentos) ? t.andamentos : []).filter(a => a && typeof a.texto === 'string');
    const abertoEm = ehData(t.abertoEm) ? t.abertoEm
      : ands.map(a => a.em).filter(ehData).sort()[0] ?? new Date().toISOString();
    return {
      ...t,
      numero: limparNumero(t.numero),
      lembrete: ehData(t.lembrete) ? new Date(t.lembrete).toISOString() : null,
      cliente: typeof t.cliente === 'string' ? t.cliente : '',
      titulo: typeof t.titulo === 'string' ? t.titulo : '',
      modulo: MODULOS.includes(t.modulo) ? t.modulo : MODULOS[0],
      urgencia: t.urgencia === 'Crítica' ? 'Urgente' : URGENCIAS.includes(t.urgencia) ? t.urgencia : 'Média',
      status: t.status === 'Retorno ao cliente' ? 'Retorno' : STATUS.includes(t.status) ? t.status : 'Aberto',
      abertoEm,
      andamentos: ands.map(a => ({ ...a, id: typeof a.id === 'string' ? a.id : novoId(), em: ehData(a.em) ? a.em : abertoEm })),
    };
  });
  const mensagens = obj.mensagens.map(m => {
    if (!m || typeof m.id !== 'string' || typeof m.titulo !== 'string') erro('mensagem malformada');
    return { ...m, texto: typeof m.texto === 'string' ? m.texto : '' };
  });
  return { ...obj, tickets, mensagens };
}
