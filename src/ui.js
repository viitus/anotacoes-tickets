// Interface. Todo texto do usuário entra via textContent/value (nunca innerHTML).
import * as M from './model.js';
import { criarAvisador } from './lembretes.js';

export function iniciarApp({ win, doc, storage }) {
  const $ = (s) => doc.querySelector(s);

  // --- helpers de DOM ---
  function h(tag, attrs = {}, ...filhos) {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const f of filhos.flat()) if (f != null && f !== false) el.append(f instanceof win.Node ? f : String(f));
    return el;
  }
  // Ícones em SVG (traço na cor do texto, acompanham o tema).
  const ICONES = {
    sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    lua: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    alarme: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M5 3 2 6M22 6l-3-3"/>',
    prancheta: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
    baixo: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
    cima: '<path d="M12 19V5M5 12l7-7 7 7"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    recolher: '<path d="m9 18 6-6-6-6"/>',
    expandir: '<path d="m15 18-6-6 6-6"/>',
  };
  function icone(nome) {
    const s = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico ico-' + nome); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ICONES[nome]; // conteúdo fixo do app, nunca texto do usuário
    return s;
  }
  const opcoes = (lista, sel) => lista.map(v => h('option', { value: v, selected: v === sel }, v));
  const pad = (n) => String(n).padStart(2, '0');
  const fmtData = M.fmtData;
  function textoLembrete(t, agora = new Date()) {
    const sit = M.situacaoLembrete(t, agora);
    if (!sit) return null;
    const d = new Date(t.lembrete);
    let txt;
    if (sit === 'vencido') {
      const min = Math.floor((agora - d) / 60000);
      txt = min < 1 ? 'venceu agora' : min < 60 ? `venceu há ${min} min` : min < 1440 ? `venceu há ${Math.floor(min / 60)}h` : `venceu há ${Math.floor(min / 1440)} dia(s)`;
    } else if (sit === 'hoje') txt = `hoje ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    else txt = `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return { sit, txt };
  }
  function etiquetaLembrete(t) {
    const r = textoLembrete(t);
    return r && h('span', { class: `etq-lembrete ${r.sit}`, title: 'Lembrete: ' + fmtData(t.lembrete) }, icone('alarme'), r.txt);
  }
  // O que a lista mostraria agora; se não mudou, a checagem periódica não redesenha (preserva cliques/seleção).
  let assinaturaLista = '';
  function calcularAssinatura() {
    return M.filtrar(estado.tickets, ui.soVencidos ? { ...filtrosBase(), vencidos: true } : { ...filtrosBase(), status: ui.status })
      .map(t => t.id + ':' + (textoLembrete(t)?.txt ?? '')).join('|');
  }
  const paraLocalInput = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('visivel');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('visivel'), 3000);
  }

  // --- estado da interface ---
  let estado = M.estadoVazio();
  const ui = { soVencidos: false, ordem: lerPref('tickets-app-ordem') === 'antigos' ? 'antigos' : 'recentes', aba: 'tickets', status: 'Aberto', modulo: '', urgencia: '', busca: '', selecionado: null, editandoAnd: null, editTexto: '', lembreteAberto: null };
  const rascunhos = {}; // texto de novo andamento por ticket
  function lerPref(k) { try { return win.localStorage.getItem(k); } catch { return null; } }
  let somenteLeitura = false;
  function podeEditar() {
    if (somenteLeitura) toast('Esta aba está somente para leitura: o app já está aberto em outra aba.');
    return !somenteLeitura;
  }

  // --- salvamento ---
  let timerSalvar = null, salvando = Promise.resolve();
  const statusSalvo = $('#status-salvo');
  function marcarStatus(txt, erro = false) {
    statusSalvo.replaceChildren(...(txt.startsWith('Salvo ') ? [icone('check'), txt] : [txt]));
    statusSalvo.classList.toggle('erro', erro);
  }
  function agendarSalvar() {
    if (somenteLeitura) return;
    marcarStatus('Salvando…');
    clearTimeout(timerSalvar);
    timerSalvar = setTimeout(salvarAgora, 250);
  }
  function salvarAgora() {
    clearTimeout(timerSalvar); timerSalvar = null;
    // Cópia no navegador é gravada na hora; o arquivo vai numa fila.
    let dados, erroLocal = null;
    try { dados = storage.salvarLocal(estado); }
    catch (e) { erroLocal = e; dados = { ...estado, salvoEm: new Date().toISOString() }; }
    salvando = salvando.then(() => storage.salvarArquivo(dados)).then(
      () => {
        if (erroLocal && storage.situacao !== 'arquivo') { marcarStatus('Erro ao salvar!', true); toast('Erro ao salvar no navegador: ' + erroLocal.message); return; }
        if (timerSalvar) return;
        marcarStatus(storage.situacao === 'arquivo' ? `Salvo (${storage.nomeArquivo})` : 'Salvo no navegador');
      },
      (e) => { marcarStatus('Erro ao salvar!', true); toast('Erro ao salvar no arquivo: ' + e.message); },
    );
    return salvando;
  }
  win.addEventListener('beforeunload', (ev) => { if (timerSalvar) { salvarAgora(); ev.preventDefault(); } });
  doc.addEventListener('visibilitychange', () => { if (doc.hidden && timerSalvar) salvarAgora(); });

  function aplicar(fn, { detalhe = true } = {}) {
    if (!podeEditar()) { render(); return false; }
    try {
      estado = fn(estado);
    } catch (e) { toast(e.message); render(); return false; }
    agendarSalvar();
    renderLista();
    if (detalhe) renderDetalhe();
    if (ui.aba === 'mensagens') renderMensagens();
    return true;
  }

  // --- banner de armazenamento ---
  function renderBanner() {
    const b = $('#banner');
    b.replaceChildren();
    const s = storage.situacao;
    if (somenteLeitura) {
      b.hidden = false;
      b.append('O app já está aberto em outra aba. Esta aba está somente para leitura (para não sobrescrever seus dados). Feche-a e use a outra.');
      return;
    }
    $('#btn-criar-arquivo').disabled = storage.modo !== 'arquivo';
    $('#btn-abrir-arquivo').disabled = storage.modo !== 'arquivo';
    if (s === 'arquivo') { b.hidden = true; return; }
    b.hidden = false;
    if (s === 'local') {
      b.append('Seus dados estão salvos neste navegador (o recurso de arquivo não está disponível). Use "Dados → Exportar backup" com frequência.');
    } else if (s === 'sem-arquivo') {
      b.append('Escolha onde salvar seus dados (um arquivo .json no seu computador). Até lá, ficam salvos no navegador. ',
        h('button', { class: 'btn primario pequeno', onclick: criarArquivo }, 'Criar arquivo novo'),
        h('button', { class: 'btn pequeno', onclick: abrirArquivo }, 'Abrir arquivo existente'));
    } else if (s === 'precisa-permissao') {
      b.append(`O navegador precisa da sua permissão para continuar usando o arquivo "${storage.nomeArquivo}". As alterações estão sendo guardadas no navegador até lá. `,
        h('button', { class: 'btn primario pequeno', onclick: reconectar }, 'Reconectar arquivo'));
    } else if (s === 'erro-arquivo') {
      b.append(`Não foi possível ler o arquivo "${storage.nomeArquivo}" (${storage.erroArquivo}). Exibindo a cópia do navegador; nada será gravado no arquivo até resolver. `,
        h('button', { class: 'btn primario pequeno', onclick: reconectar }, 'Tentar novamente'),
        h('button', { class: 'btn pequeno', onclick: abrirArquivo }, 'Abrir outro arquivo'),
        h('button', { class: 'btn pequeno', onclick: criarArquivo }, 'Criar arquivo novo'));
    }
  }

  async function criarArquivo() {
    if (!podeEditar()) return;
    try { await storage.criarArquivo(estado); renderBanner(); marcarStatus(`Salvo (${storage.nomeArquivo})`); toast('Arquivo criado. Os dados serão salvos nele automaticamente.'); }
    catch (e) { if (e.name !== 'AbortError') toast('Não foi possível criar o arquivo: ' + e.message); }
  }
  async function abrirArquivo() {
    if (!podeEditar()) return;
    if (!win.confirm('Abrir outro arquivo substitui os dados exibidos pelos do arquivo escolhido. Continuar?')) return;
    if (timerSalvar) salvarAgora();
    await salvando;
    try { estado = await storage.abrirArquivo(); ui.selecionado = null; renderBanner(); render(); marcarStatus(`Salvo (${storage.nomeArquivo})`); }
    catch (e) { if (e.name !== 'AbortError') toast(e.message); }
  }
  async function reconectar() {
    try {
      const r = await storage.reconectar();
      if (!r) { toast('Permissão não concedida.'); return; }
      estado = r; render(); marcarStatus(`Salvo (${storage.nomeArquivo})`);
    } catch (e) { toast('Erro ao reconectar: ' + e.message); }
    renderBanner();
  }

  // --- lista de tickets ---
  const filtrosBase = () => ({ modulo: ui.modulo, urgencia: ui.urgencia, busca: ui.busca });
  function renderLista() {
    for (const b of doc.querySelectorAll('.subaba')) {
      const st = b.dataset.status;
      const qtd = M.filtrar(estado.tickets, { ...filtrosBase(), status: st }).length;
      b.classList.toggle('ativa', st === ui.status);
      b.replaceChildren(b.dataset.rotulo ??= b.textContent, h('span', { class: 'qtd' }, qtd));
    }
    assinaturaLista = calcularAssinatura();
    const lista = M.filtrar(estado.tickets, ui.soVencidos ? { ...filtrosBase(), vencidos: true } : { ...filtrosBase(), status: ui.status });
    for (const b of doc.querySelectorAll('.subaba')) if (ui.soVencidos) b.classList.remove('ativa');
    corDaAba();
    const ul = $('#lista-tickets');
    ul.replaceChildren(...lista.map(t => {
      const ult = t.andamentos[0];
      const principal = t.cliente || t.titulo || 'Sem cliente';
      const sub = t.cliente ? t.titulo : '';
      return h('li', { class: `ticket-item u-${t.urgencia}${t.id === ui.selecionado ? ' selecionado' : ''}`, onclick: () => selecionar(t.id) },
        h('div', { class: 'l1' },
          h('span', { class: 'cli' }, principal),
          etiquetaLembrete(t),
          ui.status === '' || ui.soVencidos ? h('span', { class: `tag tag-status st-${chaveStatus(t.status)}` }, t.status) : null,
          h('span', { class: `badge u-${t.urgencia}` }, t.urgencia)),
        sub ? h('div', { class: 'tit' }, sub) : null,
        h('div', { class: 'meta' }, `#${t.numero} · ${t.modulo} · ${dataCurta(ult ? ult.em : t.abertoEm)}`));
    }));
    if (!lista.length) ul.append(h('li', { class: 'vazio' }, estado.tickets.length ? 'Nenhum ticket encontrado aqui.' : 'Nenhum ticket ainda. Clique em "+ Novo ticket".'));
    atualizarAvisos();
  }

  function dataCurta(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const ano = d.getFullYear() !== new Date().getFullYear() ? '/' + d.getFullYear() : '';
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}${ano}`;
  }
  const chaveStatus = (st) => ({ 'Aberto': 'aberto', 'Retorno': 'retorno', 'Fechado': 'fechado' })[st] || 'todos';
  // Cor do status da aba ativa: tinge o fundo para ver de longe em qual aba está.
  function corDaAba() {
    doc.body.dataset.statusCor = ui.aba === 'tickets' && !ui.soVencidos ? chaveStatus(ui.status) : 'todos';
  }

  // --- avisos de lembrete ---
  const avisador = criarAvisador({ win, doc, tituloBase: 'Anotações de Tickets', aoClicar: (id) => {
    if (ui.aba !== 'tickets') trocarAba('tickets');
    ui.soVencidos = false; ui.status = ''; selecionar(id);
  } });
  function atualizarAvisos() {
    const n = avisador.verificar(estado.tickets, new Date(), { notificar: !somenteLeitura });
    const b = $('#btn-vencidos');
    b.hidden = n === 0 && !ui.soVencidos;
    b.replaceChildren(icone('alarme'), `${n} vencido${n === 1 ? '' : 's'}`, ui.soVencidos ? icone('x') : '');
    b.classList.toggle('ativo', ui.soVencidos);
    const bn = $('#btn-notificacoes');
    const p = avisador.permissao;
    bn.disabled = p !== 'default';
    bn.classList.toggle('ok', p === 'granted');
    bn.textContent = p === 'granted' ? 'Notificações ativadas' : p === 'denied' ? 'Notificações bloqueadas no navegador' : p === 'indisponivel' ? 'Notificações indisponíveis' : 'Ativar notificações';
  }

  // Minimizar o painel de detalhes: vira uma barra fina; clicar num ticket reabre.
  function btnRecolher() {
    return h('button', { class: 'btn-icone btn-recolher', title: 'Minimizar painel (ver só a lista)', onclick: () => definirRecolhido(true) }, icone('recolher'));
  }
  function definirRecolhido(v) {
    ui.recolhido = v;
    try { win.localStorage.setItem('tickets-app-recolhido', v ? '1' : '0'); } catch { /* sem persistência */ }
    $('#view-tickets').classList.toggle('recolhido', v);
  }

  function selecionar(id) {
    if (ui.recolhido) definirRecolhido(false);
    ui.selecionado = id; ui.editandoAnd = null; ui.lembreteAberto = null;
    renderLista(); renderDetalhe();
  }

  // --- detalhe do ticket ---
  function renderDetalhe() {
    const box = $('#detalhe');
    const t = estado.tickets.find(x => x.id === ui.selecionado);
    if (!t) { box.replaceChildren(h('div', { class: 'vazio' }, 'Selecione um ticket na lista para ver os detalhes e o histórico.'), btnRecolher()); return; }

    const campo = (rotulo, nome, el, cls) => h('label', { class: cls }, rotulo, el);
    const alterar = (nome) => (ev) => {
      let v = ev.target.value;
      if (nome === 'abertoEm') {
        // Campo só com data: troca o dia e mantém a hora original (usada na ordem do histórico).
        if (!v) return;
        const [a, mes, dia] = v.split('-').map(Number);
        const d = new Date(estado.tickets.find(x => x.id === t.id).abertoEm);
        d.setFullYear(a, mes - 1, dia);
        v = d.toISOString();
      }
      if (!aplicar(e => M.atualizarTicket(e, t.id, { [nome]: v }), { detalhe: false })) renderDetalhe();
      else if (nome === 'urgencia' || nome === 'numero') renderCabecalho();
    };
    const inp = (nome, extra = {}) => h('input', { name: nome, value: t[nome], onchange: alterar(nome), ...extra });

    const cab = h('div', { class: 'cab-detalhe' });
    function renderCabecalho() {
      const tk = estado.tickets.find(x => x.id === t.id);
      cab.replaceChildren(
        h('h2', {}, h('span', { class: `badge u-${tk.urgencia}` }, tk.urgencia), '#' + tk.numero),
        h('span', { class: 'acoes-cab' },
        h('button', { id: 'btn-copiar-resumo', class: 'btn pequeno', title: 'Copia número, cliente, status e histórico para colar no chat/e-mail', onclick: async (ev) => {
          const b = ev.currentTarget;
          await copiar(M.resumoTicket(estado.tickets.find(x => x.id === t.id), ui.ordem));
          b.replaceChildren(icone('check'), 'Copiado!'); setTimeout(() => { b.replaceChildren(icone('prancheta'), 'Copiar resumo'); }, 1200);
        } }, icone('prancheta'), 'Copiar resumo'),
        h('button', { class: 'btn perigo pequeno', onclick: () => {
          if (win.confirm(`Excluir o ticket #${tk.numero} e todo o histórico?`)) { ui.selecionado = null; aplicar(e => M.removerTicket(e, tk.id)); }
        } }, 'Excluir ticket'), btnRecolher()));
    }
    renderCabecalho();

    const ta = h('textarea', { id: 'novo-andamento', placeholder: 'Novo andamento… (ex.: Enviei log para o N2)', value: rascunhos[t.id] ?? '',
      oninput: (ev) => { rascunhos[t.id] = ev.target.value; },
      onkeydown: (ev) => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); adicionar(); } } });
    function adicionar() {
      if (!ta.value.trim()) return;
      const texto = ta.value;
      if (aplicar(e => M.addAndamento(e, t.id, texto))) delete rascunhos[t.id];
      renderDetalhe();
      $('#novo-andamento')?.focus();
    }

    box.replaceChildren(...[
      cab,
      h('div', { class: 'grade' },
        campo('Nº do ticket', 'numero', inp('numero')),
        campo('Cliente', 'cliente', inp('cliente')),
        campo('Título', 'titulo', inp('titulo'), 'largo'),
        campo('Módulo', 'modulo', h('select', { name: 'modulo', onchange: alterar('modulo') }, opcoes(M.MODULOS, t.modulo))),
        campo('Urgência', 'urgencia', h('select', { name: 'urgencia', onchange: alterar('urgencia') }, opcoes(M.URGENCIAS, t.urgencia))),
        h('div', { class: 'linha-status largo' },
        campo('Aberto em', 'abertoEm', h('input', { name: 'abertoEm', type: 'date', value: paraLocalInput(t.abertoEm).slice(0, 10), onchange: alterar('abertoEm') })),
        // div (não label): um label repassaria cliques ao primeiro botão
        h('div', { class: 'campo-status' }, 'Status',
          h('div', { class: 'status-botoes' },
            M.STATUS.map(s => h('button', { class: `btn btn-status st-${chaveStatus(s)}` + (t.status === s ? ' ativo' : ''), 'data-status': s,
              onclick: () => aplicar(e => M.mudarStatus(e, t.id, s)) }, s)),
            areaLembrete(t))))),
      h('div', { class: 'novo-and' }, ta,
        h('div', { class: 'linha' },
          h('span', { class: 'dica' }, 'Ctrl+Enter para adicionar'),
          h('button', { id: 'btn-add-andamento', class: 'btn primario', onclick: adicionar }, 'Adicionar andamento'))),
      h('div', { class: 'ordem' }, 'Histórico',
        h('span', { class: 'ordem-botoes' },
          [['recentes', 'Recentes primeiro', 'baixo'], ['antigos', 'Antigos primeiro', 'cima']].map(([o, rot, ic]) =>
            h('button', { class: 'btn-ordem' + (ui.ordem === o ? ' ativo' : ''), 'data-ordem': o, onclick: () => {
              ui.ordem = o;
              try { win.localStorage.setItem('tickets-app-ordem', o); } catch { /* sem persistência */ }
              renderDetalhe();
            } }, icone(ic), rot)))),
      h('ul', { id: 'timeline', class: 'timeline' }, M.ordenarAndamentos(t.andamentos, ui.ordem).map(a => itemAndamento(t, a))),
    ].filter(Boolean)); // replaceChildren escreveria "null" como texto
    if (!t.andamentos.length) $('#timeline').append(h('li', { class: 'vazio' }, 'Sem andamentos ainda.'));
  }

  // Lembrete discreto: um link pequeno; o campo e os atalhos só aparecem ao clicar.
  function areaLembrete(t) {
    const abrir = () => { ui.lembreteAberto = t.id; renderDetalhe(); $('#detalhe [name=lembrete]')?.focus(); };
    const limpar = h('button', { class: 'btn-icone btn-limpar-lembrete', title: 'Limpar lembrete',
      onclick: () => { ui.lembreteAberto = null; aplicar(e => M.definirLembrete(e, t.id, null)); } }, icone('x'));
    if (ui.lembreteAberto !== t.id) {
      if (t.lembrete) {
        const r = textoLembrete(t);
        return h('span', { class: 'area-lembrete' },
          h('button', { class: `etq-lembrete ${r ? r.sit : ''} btn-etq-lembrete`, title: 'Lembrete: ' + fmtData(t.lembrete) + ' (clique para alterar)', onclick: abrir },
            icone('alarme'), r ? r.txt : fmtData(t.lembrete)), limpar);
      }
      if (t.status === 'Fechado') return null;
      return h('span', { class: 'area-lembrete' },
        h('button', { class: 'link-lembrete', title: 'Definir uma data para voltar a este ticket', onclick: abrir }, icone('alarme'), 'definir lembrete'));
    }
    return h('span', { class: 'area-lembrete aberta' },
      // Salva só ao sair do campo ou com Enter: o navegador dispara "change" a cada tecla digitada.
      h('input', { name: 'lembrete', type: 'datetime-local', title: 'Data e hora do lembrete', value: t.lembrete ? paraLocalInput(t.lembrete) : '',
        onblur: (ev) => salvarLembreteDigitado(t.id, ev.target),
        onkeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); if (ev.key === 'Escape') { ui.lembreteAberto = null; renderDetalhe(); } } }),
      [['hoje17', 'Hoje 17h'], ['amanha9', 'Amanhã 9h'], ['mais2', '+2 dias']].map(([tipo, rot]) =>
        h('button', { class: 'btn pequeno atalho-lembrete', 'data-tipo': tipo,
          onclick: () => { ui.lembreteAberto = null; aplicar(e => M.definirLembrete(e, t.id, M.atalhoLembrete(tipo, new Date()).toISOString())); } }, rot)),
      t.lembrete ? limpar : null,
      h('button', { class: 'btn-icone btn-fechar-lembrete', title: 'Fechar', onclick: () => { ui.lembreteAberto = null; renderDetalhe(); } }, icone('check')));
  }

  function salvarLembreteDigitado(id, input) {
    const tk = estado.tickets.find(x => x.id === id);
    if (!tk) return;
    const atual = tk.lembrete ? paraLocalInput(tk.lembrete) : '';
    if (input.value === atual) return;
    if (input.value === '' && input.validity && input.validity.badInput) return; // data incompleta: não apaga
    const iso = input.value ? new Date(input.value).toISOString() : null;
    aplicar(e => M.definirLembrete(e, id, iso), { detalhe: false });
  }

  function itemAndamento(t, a) {
    if (ui.editandoAnd === a.id) {
      const ta = h('textarea', { value: ui.editTexto, oninput: (ev) => { ui.editTexto = ev.target.value; } });
      const salvar = () => { ui.editandoAnd = null; aplicar(e => M.editarAndamento(e, t.id, a.id, ta.value)); };
      ta.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.ctrlKey) salvar(); if (ev.key === 'Escape') { ui.editandoAnd = null; renderDetalhe(); } });
      if (ui.focarEdicao) { ui.focarEdicao = false; setTimeout(() => ta.focus()); }
      setTimeout(() => { if (!ta.style.height) ta.style.height = Math.min(400, Math.max(60, ta.scrollHeight + 2)) + 'px'; });
      return h('li', { class: 'andamento' }, h('div', { class: 'quando' }, fmtData(a.em)), ta,
        h('div', { class: 'acoes-and', style: 'visibility:visible;display:flex;gap:4px;margin-top:4px' },
          h('button', { class: 'btn primario pequeno', onclick: salvar }, 'Salvar'),
          h('button', { class: 'btn pequeno', onclick: () => { ui.editandoAnd = null; renderDetalhe(); } }, 'Cancelar')));
    }
    return h('li', { class: 'andamento' + (a.auto ? ' auto' : '') },
      h('div', { class: 'quando' }, fmtData(a.em),
        h('span', { class: 'acoes-and' },
          a.auto ? null : h('button', { class: 'btn pequeno', onclick: () => { ui.editandoAnd = a.id; ui.editTexto = a.texto; ui.focarEdicao = true; renderDetalhe(); } }, 'Editar'),
          h('button', { class: 'btn pequeno perigo', onclick: () => { if (win.confirm('Excluir este andamento?')) aplicar(e => M.removerAndamento(e, t.id, a.id)); } }, 'Excluir'))),
      h('div', { class: 'txt' }, a.texto));
  }

  // --- mensagens padrão ---
  async function copiar(texto) {
    try { await win.navigator.clipboard.writeText(texto); }
    catch {
      const ta = h('textarea', { value: texto, style: 'position:fixed;opacity:0' });
      doc.body.append(ta); ta.select(); doc.execCommand('copy'); ta.remove();
    }
  }
  function renderMensagens() {
    const termos = M.normalizar(ui.busca).split(/\s+/).filter(Boolean);
    const lista = estado.mensagens.filter(m => termos.every(x => M.normalizar(m.titulo + ' ' + m.texto).includes(x)));
    const ul = $('#lista-mensagens');
    const tams = tamanhosMsg();
    ul.replaceChildren(...lista.map(m => cartaoMensagem(m, tams[m.id])));
    if (!lista.length) ul.append(h('li', { class: 'vazio' }, estado.mensagens.length ? 'Nenhuma mensagem encontrada.' : 'Nenhuma mensagem ainda. Clique em "+ Nova mensagem".'));
  }

  // Cartão de mensagem editável no próprio lugar: clique e digite; salva ao sair do campo, Esc desfaz.
  const msgAtual = (id) => estado.mensagens.find(x => x.id === id);
  function cartaoMensagem(m, tam) {
    const ro = somenteLeitura;
    const titulo = h('input', { class: 'msg-titulo', name: 'titulo', value: m.titulo, readOnly: ro, placeholder: 'Título da mensagem', title: 'Clique para editar o título' });
    const texto = h('textarea', { class: 'msg-texto', name: 'texto', value: m.texto, readOnly: ro, placeholder: 'Texto da mensagem…', title: 'Clique para editar o texto' });
    const ajustarAltura = () => {
      if (li.classList.contains('ajustado')) { texto.style.height = ''; return; }
      texto.style.height = 'auto';
      texto.style.height = Math.min(220, Math.max(44, texto.scrollHeight + 2)) + 'px';
    };
    for (const campo of [titulo, texto]) {
      let original = '';
      campo.addEventListener('focus', () => { original = campo.value; });
      campo.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') { campo.value = original; ajustarAltura(); campo.blur(); }
        if (ev.key === 'Enter' && campo === titulo) { ev.preventDefault(); texto.focus(); }
      });
      campo.addEventListener('blur', () => {
        const atual = msgAtual(m.id);
        if (!atual || ro) return;
        const nome = campo.name;
        if (campo.value === atual[nome]) return;
        if (nome === 'titulo' && !campo.value.trim()) {
          if (ui.msgNova === m.id) return; // cartão novo: decide ao sair do cartão
          campo.value = atual.titulo; toast('O título não pode ficar vazio.'); return;
        }
        if (!podeEditar()) { campo.value = atual[nome]; return; }
        estado = M.atualizarMensagem(estado, m.id, { [nome]: campo.value });
        agendarSalvar();
      });
    }
    texto.addEventListener('input', ajustarAltura);
    const li = h('li', { class: 'mensagem' + (tam ? ' ajustado' : ''), 'data-id': m.id,
      style: tam ? `width:${tam.w}px;height:${tam.h}px` : null,
      onfocusout: (ev) => {
        // Cartão novo deixado sem nada escrito: some.
        if (ui.msgNova !== m.id || li.contains(ev.relatedTarget)) return;
        ui.msgNova = null;
        if (!titulo.value.trim() && !texto.value.trim()) { estado = M.removerMensagem(estado, m.id); agendarSalvar(); renderMensagens(); }
        else if (!titulo.value.trim()) { estado = M.atualizarMensagem(estado, m.id, { titulo: 'Sem título', texto: texto.value }); agendarSalvar(); titulo.value = 'Sem título'; }
      } },
      titulo, texto,
      h('div', { class: 'acoes' },
        h('button', { class: 'btn primario btn-copiar', onclick: async (ev) => {
          const b = ev.currentTarget ?? ev.target;
          await copiar(texto.value);
          b.textContent = 'Copiado!'; setTimeout(() => { b.textContent = 'Copiar'; }, 1200);
        } }, 'Copiar'),
        h('button', { class: 'btn perigo btn-excluir', onclick: () => {
          const atual = msgAtual(m.id);
          if (atual && win.confirm(`Excluir a mensagem "${atual.titulo}"?`)) aplicar(e => M.removerMensagem(e, m.id));
        } }, 'Excluir')));
    win.requestAnimationFrame(ajustarAltura);
    return li;
  }
  function novaMensagem() {
    if (!podeEditar()) return;
    ui.busca = ''; $('#busca').value = '';
    const { estado: e, mensagem } = M.criarMensagem(estado, { titulo: 'Nova mensagem', texto: '' });
    estado = { ...e, mensagens: [mensagem, ...e.mensagens.filter(x => x.id !== mensagem.id)] }; // no início da lista
    ui.msgNova = mensagem.id;
    agendarSalvar(); renderMensagens();
    const t = doc.querySelector(`#lista-mensagens .mensagem[data-id="${mensagem.id}"] .msg-titulo`);
    t.value = ''; t.focus();
  }

  // Tamanhos das mensagens (preferência de tela, fica só neste navegador; não vai para o arquivo de dados).
  function lerJson(k) { try { return JSON.parse(lerPref(k)) || null; } catch { return null; } }
  function gravarJson(k, v) { try { win.localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem persistência */ } }
  const tamanhosMsg = () => lerJson('tickets-app-tam-msg') || {};
  // Ao soltar o mouse depois de arrastar o canto de um elemento, chama aoMudar se o tamanho mudou.
  function aoRedimensionar(seletor, aoMudar) {
    doc.addEventListener('pointerdown', (ev) => {
      const el = ev.target.closest?.(seletor);
      if (!el) return;
      const w = el.offsetWidth, hh = el.offsetHeight;
      doc.addEventListener('pointerup', () => {
        if ((el.offsetWidth !== w || el.offsetHeight !== hh) && el.offsetWidth > 0) aoMudar(el);
      }, { once: true });
    });
  }
  aoRedimensionar('#lista-mensagens .mensagem', (el) => {
    el.classList.add('ajustado'); // antes de medir: sem isso o cartão ainda estica para preencher a linha
    const t = tamanhosMsg();
    t[el.dataset.id] = { w: el.offsetWidth, h: el.offsetHeight };
    gravarJson('tickets-app-tam-msg', t);
  });
  // Duplo clique no título do cartão volta ao tamanho padrão.
  doc.addEventListener('dblclick', (ev) => {
    const card = ev.target.closest?.('#lista-mensagens .mensagem.ajustado');
    if (!card || ev.target !== card) return; // duplo clique na borda/fundo do cartão
    const t = tamanhosMsg(); delete t[card.dataset.id]; gravarJson('tickets-app-tam-msg', t);
    renderMensagens();
  });

  // --- diálogos ---
  const dlgT = $('#dlg-ticket');
  dlgT.querySelector('[name=modulo]').append(...opcoes(M.MODULOS));
  dlgT.querySelector('[name=urgencia]').append(...opcoes(M.URGENCIAS, 'Média'));
  for (const d of [dlgT]) d.querySelector('.btn-cancelar').addEventListener('click', () => d.close());

  function abrirDlgTicket() {
    const f = dlgT.querySelector('form');
    f.reset();
    if (ui.modulo) f.modulo.value = ui.modulo;
    f.urgencia.value = 'Média';
    dlgT.querySelector('.erro').textContent = '';
    dlgT.showModal();
  }
  dlgT.querySelector('form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!podeEditar()) return;
    const f = ev.target;
    try {
      const r = M.criarTicket(estado, { numero: f.numero.value, cliente: f.cliente.value, titulo: f.titulo.value, modulo: f.modulo.value, urgencia: f.urgencia.value });
      estado = r.estado;
      dlgT.close();
      ui.status = 'Aberto'; ui.selecionado = r.ticket.id;
      agendarSalvar(); renderLista(); renderDetalhe();
      $('#novo-andamento')?.focus();
    } catch (e) { dlgT.querySelector('.erro').textContent = e.message; }
  });


  // --- navegação e controles ---
  function trocarAba(aba) {
    ui.aba = aba;
    $('#aba-tickets').classList.toggle('ativa', aba === 'tickets');
    $('#aba-mensagens').classList.toggle('ativa', aba === 'mensagens');
    $('#view-tickets').hidden = aba !== 'tickets';
    $('#view-mensagens').hidden = aba !== 'mensagens';
    $('#btn-novo').textContent = aba === 'tickets' ? '+ Novo ticket' : '+ Nova mensagem';
    corDaAba();
    render();
  }
  $('#aba-tickets').addEventListener('click', () => trocarAba('tickets'));
  $('#aba-mensagens').addEventListener('click', () => trocarAba('mensagens'));
  $('#btn-novo').addEventListener('click', () => (ui.aba === 'tickets' ? abrirDlgTicket() : novaMensagem()));
  // Busca só redesenha a lista (não descarta o que está sendo digitado no detalhe).
  $('#busca').addEventListener('input', (ev) => { ui.busca = ev.target.value; if (ui.aba === 'tickets') renderLista(); else renderMensagens(); });
  for (const b of doc.querySelectorAll('.subaba')) b.addEventListener('click', () => { ui.status = b.dataset.status; ui.soVencidos = false; renderLista(); });
  $('#btn-vencidos').addEventListener('click', () => { ui.soVencidos = !ui.soVencidos; renderLista(); });
  $('#btn-notificacoes').addEventListener('click', async () => {
    fecharMenu();
    const p = await avisador.pedirPermissao();
    toast(p === 'granted' ? 'Notificações ativadas: você será avisado quando um lembrete vencer.' : 'O navegador não permitiu notificações. O título da aba continuará avisando.');
    atualizarAvisos();
  });
  // Checa lembretes a cada 30 s (o app fica aberto o dia todo).
  win.setInterval(() => {
    if (ui.aba === 'tickets' && calcularAssinatura() !== assinaturaLista) renderLista(); else atualizarAvisos();
  }, 30000);
  $('#filtro-modulo').append(...opcoes(M.MODULOS));
  $('#filtro-urgencia').append(...opcoes(M.URGENCIAS));
  $('#filtro-modulo').addEventListener('change', (ev) => { ui.modulo = ev.target.value; renderLista(); });
  $('#filtro-urgencia').addEventListener('change', (ev) => { ui.urgencia = ev.target.value; renderLista(); });

  // Modo noturno: a escolha fica salva neste navegador.
  const raiz = doc.documentElement, btnTema = $('#btn-tema');
  function mostrarTema() {
    const escuro = raiz.dataset.tema === 'escuro';
    btnTema.replaceChildren(icone(escuro ? 'lua' : 'sol'));
    btnTema.title = escuro ? 'Modo noturno ativo (clique para o modo claro)' : 'Modo claro ativo (clique para o modo noturno)';
  }
  btnTema.addEventListener('click', () => {
    raiz.dataset.tema = raiz.dataset.tema === 'escuro' ? 'claro' : 'escuro';
    try { win.localStorage.setItem('tickets-app-tema', raiz.dataset.tema); } catch { /* sem persistência */ }
    mostrarTema();
  });
  mostrarTema();

  const barraDetalhe = $('#barra-detalhe');
  barraDetalhe.append(icone('expandir'));
  barraDetalhe.addEventListener('click', () => definirRecolhido(false));
  definirRecolhido(lerPref('tickets-app-recolhido') === '1');

  // Tamanhos ajustáveis (lista × anotações e caixa de novo andamento), lembrados neste navegador.
  const PREF_TAM = { larg: 'tickets-app-lista-larg', alt: 'tickets-app-lista-alt', and: 'tickets-app-and-alt' };
  const salvarPref = (k, v) => { try { v == null ? win.localStorage.removeItem(k) : win.localStorage.setItem(k, v); } catch { /* sem persistência */ } };
  function aplicarTamanhos() {
    const larg = parseFloat(lerPref(PREF_TAM.larg)), alt = parseFloat(lerPref(PREF_TAM.alt)), and = parseFloat(lerPref(PREF_TAM.and));
    larg > 0 ? raiz.style.setProperty('--lista-larg', larg + '%') : raiz.style.removeProperty('--lista-larg');
    alt > 0 ? raiz.style.setProperty('--lista-alt', alt + '%') : raiz.style.removeProperty('--lista-alt');
    and > 0 ? raiz.style.setProperty('--and-alt', and + 'px') : raiz.style.removeProperty('--and-alt');
  }
  aplicarTamanhos();
  const emPe = () => win.matchMedia('(orientation: portrait)').matches;
  const divisor = $('#divisor'), viewT = $('#view-tickets');
  function definirDivisao(pct) {
    const p = Math.round(Math.min(85, Math.max(15, pct)) * 10) / 10;
    salvarPref(emPe() ? PREF_TAM.alt : PREF_TAM.larg, p);
    aplicarTamanhos();
  }
  function pctAtual() {
    const v = viewT.getBoundingClientRect(), l = $('.coluna-lista').getBoundingClientRect();
    return emPe() ? (l.height / v.height) * 100 : (l.width / v.width) * 100;
  }
  divisor.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    divisor.classList.add('arrastando'); doc.body.classList.add('redimensionando');
    const mover = (e) => {
      const v = viewT.getBoundingClientRect();
      definirDivisao(emPe() ? ((e.clientY - v.top) / v.height) * 100 : ((e.clientX - v.left) / v.width) * 100);
    };
    const soltar = () => {
      divisor.classList.remove('arrastando'); doc.body.classList.remove('redimensionando');
      win.removeEventListener('pointermove', mover); win.removeEventListener('pointerup', soltar); win.removeEventListener('pointercancel', soltar);
    };
    win.addEventListener('pointermove', mover);
    win.addEventListener('pointerup', soltar); win.addEventListener('pointercancel', soltar);
  });
  divisor.addEventListener('dblclick', () => { salvarPref(emPe() ? PREF_TAM.alt : PREF_TAM.larg, null); aplicarTamanhos(); });
  divisor.addEventListener('keydown', (ev) => {
    const passo = { ArrowLeft: -2, ArrowUp: -2, ArrowRight: 2, ArrowDown: 2 }[ev.key];
    if (passo) { ev.preventDefault(); definirDivisao(pctAtual() + passo); }
  });
  // Caixa de novo andamento: ao soltar depois de arrastar o canto, guarda a altura.
  doc.addEventListener('pointerdown', (ev) => {
    const ta = ev.target.closest?.('#novo-andamento');
    if (!ta) return;
    const antes = ta.offsetHeight;
    doc.addEventListener('pointerup', () => {
      if (ta.offsetHeight !== antes && ta.offsetHeight > 0) { salvarPref(PREF_TAM.and, ta.offsetHeight); ta.style.removeProperty('height'); aplicarTamanhos(); }
    }, { once: true });
  });

  const fecharMenu = () => { $('.menu-dados').open = false; };
  $('#btn-criar-arquivo').addEventListener('click', () => { fecharMenu(); criarArquivo(); });
  $('#btn-abrir-arquivo').addEventListener('click', () => { fecharMenu(); abrirArquivo(); });
  $('#btn-exportar').addEventListener('click', () => { fecharMenu(); storage.exportar(estado); });
  $('#btn-importar').addEventListener('click', () => { fecharMenu(); $('#input-importar').click(); });
  $('#input-importar').addEventListener('change', async (ev) => {
    const arq = ev.target.files[0];
    ev.target.value = '';
    if (!arq) return;
    try {
      const novo = await storage.importar(arq);
      if (!podeEditar()) return;
      if (!win.confirm(`Importar "${arq.name}" (${novo.tickets.length} tickets, ${novo.mensagens.length} mensagens)? Os dados atuais serão substituídos.`)) return;
      estado = novo; ui.selecionado = null; agendarSalvar(); render(); toast('Backup importado.');
    } catch (e) { toast(e.message); }
  });
  doc.addEventListener('click', (ev) => { if (!ev.target.closest('.menu-dados')) fecharMenu(); });
  doc.addEventListener('keydown', (ev) => {
    if (ev.key === '/' && !ev.target.closest('input, textarea, select')) { ev.preventDefault(); $('#busca').focus(); }
  });

  function render() {
    if (ui.aba === 'tickets') { renderLista(); renderDetalhe(); } else renderMensagens();
  }

  // --- início ---
  // Uma aba por vez: a segunda fica somente leitura para não sobrescrever a primeira.
  const trava = win.navigator.locks
    ? new Promise(ok => win.navigator.locks.request('tickets-app-aba', { ifAvailable: true }, (lock) => {
        ok(!!lock);
        return lock ? new Promise(() => {}) : undefined;
      })).catch(() => true)
    : Promise.resolve(true);
  trava.then((temTrava) => { somenteLeitura = !temTrava; return storage.carregar(); }).then((e) => { estado = e; }, (e) => toast('Erro ao carregar dados: ' + e.message))
    .finally(() => {
      renderBanner(); render();
      marcarStatus(storage.situacao === 'arquivo' ? `Arquivo: ${storage.nomeArquivo}` : '');
    });
}
