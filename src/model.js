// Lógica de dados pura e imutável. Sem acesso a DOM ou armazenamento.

export const MODULOS = ['Notas', 'Protesto', 'RTDPJ'];
export const URGENCIAS = ['Baixa', 'Média', 'Alta', 'Crítica'];
export const STATUS = ['Aberto', 'Retorno ao cliente', 'Fechado'];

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
    andamentos: [],
  };
  return { estado: { ...estado, tickets: [...estado.tickets, ticket] }, ticket };
}

export function atualizarTicket(estado, id, campos) {
  const c = { ...campos };
  delete c.id; delete c.andamentos; delete c.status;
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
    return { ...t, status: novoStatus, andamentos: [and, ...t.andamentos] };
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

export function filtrar(tickets, { status, modulo, urgencia, busca } = {}) {
  const termos = normalizar(busca).split(/\s+/).map(x => x.replace(/^#+/, '')).filter(Boolean);
  return tickets
    .filter(t => !status || t.status === status)
    .filter(t => !modulo || t.modulo === modulo)
    .filter(t => !urgencia || t.urgencia === urgencia)
    .filter(t => {
      if (!termos.length) return true;
      const alvo = normalizar([t.numero, t.cliente, t.titulo, t.modulo, ...t.andamentos.map(a => a.texto)].join(' '));
      return termos.every(x => alvo.includes(x));
    })
    .sort((a, b) =>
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
      cliente: typeof t.cliente === 'string' ? t.cliente : '',
      titulo: typeof t.titulo === 'string' ? t.titulo : '',
      modulo: MODULOS.includes(t.modulo) ? t.modulo : MODULOS[0],
      urgencia: URGENCIAS.includes(t.urgencia) ? t.urgencia : 'Média',
      status: STATUS.includes(t.status) ? t.status : 'Aberto',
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
