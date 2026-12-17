// Teste de fumaça: abre dist/index.html no Chromium e simula o uso real.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';
import path from 'node:path';

const url = 'file://' + path.resolve('dist/index.html');
const shot = process.argv[2];
const browser = await chromium.launch();
const erros = [];

async function nova(ctx, { semApi = true } = {}) {
  const page = await ctx.newPage();
  page.on('pageerror', e => { erros.push(e.message); console.log('PAGEERR', e.message); });
  page.on('dialog', d => d.accept());
  await page.addInitScript((semApi) => {
    if (semApi) { delete window.showSaveFilePicker; delete window.showOpenFilePicker; }
    window.__copiado = null;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.__copiado = t; } } });
  }, semApi);
  await page.goto(url);
  await page.locator('#banner').waitFor({ state: 'visible' }); // app terminou de carregar
  return page;
}

// Fecha a aba e abre o app de novo (como o usuário faz). Recarregar a mesma aba no Chromium
// de teste às vezes mostra o localStorage vazio — artefato do ambiente, não do app.
async function reabrir(p) {
  const c = p.context();
  // Conteúdo salvo, sem o horário do salvamento (que muda quando um salvamento pendente termina).
  const foto = () => JSON.stringify(Object.entries(localStorage).sort().map(([k, v]) => {
    try { const o = JSON.parse(v); if (o && typeof o === 'object') delete o.salvoEm; return [k, o]; } catch { return [k, v]; }
  }));
  await p.waitForTimeout(400); // deixa o salvamento automático (250 ms) terminar
  const esperado = await p.evaluate(foto);
  await p.close();
  // Às vezes a aba nova do Chromium de teste começa com o armazenamento vazio (artefato do perfil temporário);
  // tenta de novo algumas vezes. Os dados TÊM de aparecer, senão o teste falha.
  for (let tentativa = 1; ; tentativa++) {
    const n = await nova(c);
    const visto = await n.evaluate(foto);
    if (visto === esperado) return n;
    if (tentativa === 5) { assert.equal(visto, esperado, 'dados salvos devem aparecer ao reabrir o app'); }
    await n.close();
    await new Promise(r => setTimeout(r, 500));
  }
}

// Cartão de mensagem pelo título (o título é um campo editável, então hasText não serve).
async function cartao(pg, titulo) {
  const i = await pg.evaluate(t => [...document.querySelectorAll('#lista-mensagens .mensagem')].findIndex(li => li.querySelector('.msg-titulo').value === t), titulo);
  assert.ok(i >= 0, 'cartão não encontrado: ' + titulo);
  return pg.locator('#lista-mensagens .mensagem').nth(i);
}
// "+ Nova mensagem": cria cartão vazio no início com o título em foco.
async function novaMensagem(pg, titulo, texto) {
  await pg.click('#btn-novo');
  assert.equal(await pg.evaluate(() => document.activeElement?.className), 'msg-titulo');
  await pg.keyboard.type(titulo);
  await pg.keyboard.press('Enter'); // vai para o texto
  await pg.keyboard.insertText(texto);
  await pg.locator('#busca').click(); // sai do cartão: salva
}

async function criarTicket(page, d) {
  await page.click('#btn-novo');
  const f = page.locator('#dlg-ticket');
  await f.locator('[name=numero]').fill(d.numero);
  await f.locator('[name=cliente]').fill(d.cliente);
  await f.locator('[name=titulo]').fill(d.titulo);
  await f.locator('[name=modulo]').selectOption(d.modulo);
  await f.locator('[name=urgencia]').selectOption(d.urgencia);
  await f.locator('button[type=submit]').click();
}

// --- modo local ---
const ctx = await browser.newContext({ viewport: { width: 1400, height: 850 }, deviceScaleFactor: shot ? 2 : 1 });
// Aba "guarda" na mesma origem (file://) aberta o teste todo: no perfil temporário do Chromium,
// fechar a última aba da origem descarta o localStorage — num navegador real ele fica em disco.
const guarda = await ctx.newPage();
await guarda.goto('file://' + path.resolve('test/guarda.html'));
let page = await nova(ctx);
assert.match(await page.locator('#banner').innerText(), /navegador/i);

await criarTicket(page, { numero: '48213', cliente: 'Cartório João', titulo: 'Erro ao emitir nota', modulo: 'Notas', urgencia: 'Urgente' });
await criarTicket(page, { numero: '48190', cliente: 'Cartório Y', titulo: 'Troca de servidor', modulo: 'Protesto', urgencia: 'Alta' });
// duplicado avisa e não cria
await criarTicket(page, { numero: '48190', cliente: 'X', titulo: 'dup', modulo: 'RTDPJ', urgencia: 'Baixa' });
assert.match(await page.locator('#dlg-ticket .erro').innerText(), /já existe/i);
await page.locator('#dlg-ticket .btn-cancelar').click();
assert.equal(await page.locator('#lista-tickets .ticket-item').count(), 2);

// ordem: Urgente primeiro
assert.match(await page.locator('#lista-tickets .ticket-item').first().innerText(), /48213/);

// abrir ticket, andamento com HTML literal, Ctrl+Enter
await page.locator('#lista-tickets .ticket-item', { hasText: '48213' }).click();
await page.fill('#novo-andamento', 'Enviei log <b>x</b> para o N2');
await page.press('#novo-andamento', 'Control+Enter');
assert.equal(await page.locator('#timeline .andamento').count(), 1);
assert.match(await page.locator('#timeline .andamento').first().innerText(), /<b>x<\/b>/);
assert.doesNotMatch(await page.locator('#lista-tickets .ticket-item', { hasText: '48213' }).innerText(), /Enviei log/); // lista mostra só cliente, título e dados discretos

// mudar status para Fechado
await page.click('#detalhe .btn-status[data-status="Fechado"]');
assert.equal(await page.locator('#timeline .andamento').count(), 2);
assert.equal(await page.locator('#lista-tickets .ticket-item').count(), 1); // aba Abertos
await page.click('.subaba[data-status="Fechado"]');
assert.match(await page.locator('#lista-tickets').innerText(), /48213/);
assert.match(await page.locator('.subaba[data-status="Fechado"]').innerText(), /1/);

// busca sem acento (Todos)
await page.click('.subaba[data-status=""]');
await page.fill('#busca', 'joao');
assert.equal(await page.locator('#lista-tickets .ticket-item').count(), 1);
await page.fill('#busca', '');

// editar campo no detalhe
await page.locator('#lista-tickets .ticket-item', { hasText: '48190' }).click();
await page.locator('#detalhe [name=cliente]').fill('Cartório Ypsilon');
await page.locator('#detalhe [name=cliente]').blur();
assert.match(await page.locator('#lista-tickets').innerText(), /Ypsilon/);

if (shot) await page.screenshot({ path: shot + '-tickets.png' });

// mensagens
await page.click('#aba-mensagens');
await novaMensagem(page, 'Retificação', 'Olá! Para retificar, siga:\n1. ...');
await (await cartao(page, 'Retificação')).locator('.btn-copiar').click();
assert.equal(await page.evaluate(() => window.__copiado), 'Olá! Para retificar, siga:\n1. ...');
assert.equal(await page.locator('dialog#dlg-mensagem').count(), 0); // sem janela por cima
assert.equal(await page.locator('#lista-mensagens .btn-editar').count(), 0);
// cartão novo deixado vazio some
await page.click('#btn-novo');
assert.equal(await page.locator('#lista-mensagens .mensagem').count(), 2);
await page.locator('#busca').click();
assert.equal(await page.locator('#lista-mensagens .mensagem').count(), 1);
// editar direto no cartão: texto e título salvam ao sair; Esc desfaz
const c1 = await cartao(page, 'Retificação');
await c1.locator('.msg-texto').fill('Texto novo');
await c1.locator('.msg-titulo').click();
await page.keyboard.press('End'); await page.keyboard.type(' X');
await page.keyboard.press('Escape');
assert.equal(await c1.locator('.msg-titulo').inputValue(), 'Retificação');
await c1.locator('.msg-titulo').fill('');
await page.locator('#busca').click();
assert.equal(await c1.locator('.msg-titulo').inputValue(), 'Retificação'); // título vazio não vale
await c1.locator('.btn-copiar').click();
assert.equal(await page.evaluate(() => window.__copiado), 'Texto novo');
await c1.locator('.msg-texto').fill('Olá! Para retificar, siga:\n1. ...');
await page.locator('#busca').click();
// topo sem o nome do app; aba renomeada
assert.equal(await page.locator('.marca').count(), 0);
assert.equal((await page.locator('#aba-mensagens').innerText()).trim(), 'Mensagens');
assert.equal(await page.title(), 'Anotações de Tickets');
if (shot) await page.screenshot({ path: shot + '-mensagens.png' });

// recarregar mantém dados
page = await reabrir(page);
assert.equal(await page.locator('#lista-tickets .ticket-item').count(), 1);
await page.click('.subaba[data-status=""]');
assert.equal(await page.locator('#lista-tickets .ticket-item').count(), 2);
await page.click('#aba-mensagens');
assert.equal(await page.locator('#lista-mensagens .mensagem').count(), 1);
assert.equal(await (await cartao(page, 'Retificação')).locator('.msg-texto').inputValue(), 'Olá! Para retificar, siga:\n1. ...'); // edição persistiu

// importar inválido não altera dados
await page.click('#aba-tickets');
await page.setInputFiles('#input-importar', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"foo":1}') });
await page.waitForTimeout(200);
assert.match(await page.locator('#toast').innerText(), /inválido/i);
assert.equal(await page.locator('#lista-tickets .ticket-item').count(), 2);


// --- M2: rascunho de andamento sobrevive à troca de ticket ---
await page.click('.subaba[data-status=""]');
await page.locator('#lista-tickets .ticket-item', { hasText: '48190' }).click();
await page.fill('#novo-andamento', 'rascunho pendente');
await page.locator('#lista-tickets .ticket-item', { hasText: '48213' }).click();
await page.locator('#lista-tickets .ticket-item', { hasText: '48190' }).click();
assert.equal(await page.inputValue('#novo-andamento'), 'rascunho pendente');

// --- M1: digitar na busca não descarta edição de andamento ---
await page.locator('#lista-tickets .ticket-item', { hasText: '48213' }).click();
await page.locator('#timeline .andamento').last().hover();
await page.locator('#timeline .andamento').last().locator('button', { hasText: 'Editar' }).click();
await page.locator('#timeline textarea').fill('texto editado');
await page.click('#busca');
await page.keyboard.type('4');
assert.equal(await page.locator('#timeline textarea').inputValue(), 'texto editado');
assert.equal(await page.evaluate(() => document.activeElement.id), 'busca');
await page.fill('#busca', '');

// --- I2: segunda aba fica somente leitura ---
const outra = await nova(ctx);
assert.match(await outra.locator('#banner').innerText(), /outra aba/i);
await outra.close();


// --- modo noturno: alterna, muda cores e persiste ---
await page.click('#aba-tickets');
const fundo = async () => { await page.click('.subaba[data-status=""]'); return page.evaluate(() => getComputedStyle(document.body).backgroundColor); }; // aba Todos: sem tinta de status
const claro = await fundo();
await page.click('#btn-tema');
assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), 'escuro');
assert.notEqual(await fundo(), claro);
if (shot) await page.screenshot({ path: shot + '-escuro.png' });
page = await reabrir(page);
assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), 'escuro');
await page.click('#btn-tema');
assert.equal(await page.evaluate(() => document.documentElement.dataset.tema), 'claro');
assert.equal(await fundo(), claro);


// --- lembretes ---
await page.click('.subaba[data-status=""]');
const item = (n) => page.locator('#lista-tickets .ticket-item', { hasText: n });
await item('48190').click();
await page.click('#detalhe .btn-status[data-status="Retorno"]');
// lembrete discreto: só um link; o campo aparece ao clicar
assert.equal(await page.locator('#detalhe [name=lembrete]').count(), 0);
await page.click('#detalhe .link-lembrete');
await page.locator('#detalhe [name=lembrete]').fill('2020-01-01T09:00');
await page.locator('#detalhe [name=lembrete]').blur();
assert.equal(await item('48190').locator('.etq-lembrete.vencido').count(), 1);
await page.click('#detalhe .btn-fechar-lembrete');
assert.equal(await page.locator('#detalhe .btn-etq-lembrete.vencido').count(), 1);
assert.match(await page.locator('#btn-vencidos').innerText(), /1 vencido/);
assert.ok((await page.title()).startsWith('(1) ⏰'));
assert.match(await item('48190').innerText(), /^[\s\S]*48190/); // continua na lista
assert.match(await page.locator('#lista-tickets .ticket-item').first().innerText(), /48190/); // vencido no topo
await page.click('#btn-vencidos');
assert.equal(await page.locator('#lista-tickets .ticket-item').count(), 1);
await page.click('#btn-vencidos');
assert.equal(await page.locator('#lista-tickets .ticket-item').count(), 2);
await page.click('#detalhe .btn-etq-lembrete'); // clicar na etiqueta reabre o campo
await page.click('#detalhe .atalho-lembrete[data-tipo="amanha9"]');
assert.equal(await page.locator('#detalhe [name=lembrete]').count(), 0); // atalho fecha o campo
assert.equal(await item('48190').locator('.etq-lembrete.vencido').count(), 0);
assert.equal(await item('48190').locator('.etq-lembrete').count(), 1);
assert.equal(await page.title(), 'Anotações de Tickets');
assert.ok(await page.locator('#btn-vencidos').isHidden());
await page.click('#detalhe .btn-limpar-lembrete');
assert.equal(await item('48190').locator('.etq-lembrete').count(), 0);
await page.click('#detalhe .link-lembrete');
await page.click('#detalhe .atalho-lembrete[data-tipo="mais2"]');
await page.click('#detalhe .btn-status[data-status="Fechado"]');
assert.equal(await item('48190').locator('.etq-lembrete').count(), 0);
assert.equal(await page.locator('#detalhe .link-lembrete').count(), 0); // fechado: sem link de lembrete

// --- cor do status da aba ativa ---
for (const [st, cor] of [['Aberto', 'aberto'], ['Retorno', 'retorno'], ['Fechado', 'fechado'], ['', 'todos']]) {
  await page.click(`.subaba[data-status="${st}"]`);
  assert.equal(await page.evaluate(() => document.body.dataset.statusCor), cor);
}
await page.click('#aba-mensagens');
assert.equal(await page.evaluate(() => document.body.dataset.statusCor), 'todos');
await page.click('#aba-tickets');
// tema mostra o modo atual com ícone (sem emoji)
assert.equal(await page.locator('#btn-tema svg.ico-sol').count(), 1);
// lista: cliente em destaque, título e linha discreta com nº
assert.equal(await item('48213').locator('.cli').innerText(), 'Cartório João');
assert.equal(await item('48213').locator('.tit').innerText(), 'Erro ao emitir nota');
assert.match(await item('48213').locator('.meta').innerText(), /^#48213 · Notas · \d{2}\/\d{2}$/); // só data, sem hora
// "Aberto em" só com data; trocar o dia mantém a hora original
await item('48213').click();
assert.equal(await page.locator('#detalhe [name=abertoEm]').getAttribute('type'), 'date');
const horaAntes = await page.evaluate(() => JSON.parse(localStorage.getItem('tickets-app')).tickets.find(t => t.numero === '48213').abertoEm);
await page.locator('#detalhe [name=abertoEm]').fill('2026-03-05');
await page.locator('#detalhe [name=abertoEm]').blur();
await page.waitForTimeout(400);
const horaDepois = await page.evaluate(() => JSON.parse(localStorage.getItem('tickets-app')).tickets.find(t => t.numero === '48213').abertoEm);
const dl = new Date(horaDepois), da = new Date(horaAntes);
assert.deepEqual([dl.getFullYear(), dl.getMonth(), dl.getDate()], [2026, 2, 5]);
assert.deepEqual([dl.getHours(), dl.getMinutes()], [da.getHours(), da.getMinutes()]);
// botões de status ao lado de "Aberto em", na mesma linha
const bAberto = await page.locator('#detalhe [name=abertoEm]').boundingBox(), bStatus = await page.locator('#detalhe .campo-status').boundingBox();
assert.ok(Math.abs(bAberto.y - bStatus.y) < 25 && bStatus.x > bAberto.x + bAberto.width, 'status ao lado de Aberto em');
await item('48190').click();
assert.doesNotMatch(await page.locator('body').innerText(), /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u); // nenhum emoji na tela

// --- copiar resumo ---
await page.click('#btn-copiar-resumo');
const resumo = await page.evaluate(() => window.__copiado);
assert.match(resumo, /^Ticket #48190 — Troca de servidor\n/);
assert.match(resumo, /Histórico:\n/);

// --- ordem do histórico ---
await item('48213').click();
const primeiro = () => page.locator('#timeline .andamento .txt').first().innerText();
assert.match(await primeiro(), /^Status:/);
await page.click('.btn-ordem[data-ordem="antigos"]');
assert.doesNotMatch(await primeiro(), /^Status:/);
page = await reabrir(page);
await page.click('.subaba[data-status=""]');
await item('48213').click();
assert.doesNotMatch(await primeiro(), /^Status:/);
assert.equal(await page.locator('.btn-ordem.ativo').getAttribute('data-ordem'), 'antigos');
await page.click('.btn-ordem[data-ordem="recentes"]');
assert.match(await primeiro(), /^Status:/);
if (shot) await page.screenshot({ path: shot + '-lembrete.png' });
assert.doesNotMatch(await page.locator('#detalhe').innerText(), /\b(null|undefined)\b/); // ticket fechado sem lixo na tela


// --- digitar no campo de lembrete não salva a cada tecla ---
{
  const ctx3 = await browser.newContext({ viewport: { width: 1400, height: 850 }, locale: 'pt-BR' });
  const p3 = await nova(ctx3);
  await p3.clock.install();
  await p3.click('#btn-novo');
  await p3.fill('#dlg-ticket [name=numero]', '777');
  await p3.click('#dlg-ticket button[type=submit]');
  await p3.click('#detalhe .link-lembrete');
  await p3.click('#detalhe .atalho-lembrete[data-tipo="mais2"]');
  await p3.click('#detalhe .btn-etq-lembrete');
  const antes = await p3.locator('#detalhe [name=lembrete]').inputValue();
  await p3.locator('#detalhe [name=lembrete]').click({ position: { x: 12, y: 10 } });
  await p3.keyboard.type('0');
  assert.equal(await p3.evaluate(() => document.activeElement?.name), 'lembrete'); // campo continua em edição
  await p3.keyboard.type('1');
  await p3.keyboard.press('Tab');
  await p3.locator('#banner').click(); // tira o foco
  const depois = await p3.locator('#detalhe [name=lembrete]').inputValue();
  assert.notEqual(depois, antes);
  assert.match(depois, /^\d{4}-(01-\d{2}|\d{2}-01)T09:00$/); // digitou "01" no 1º segmento (dia ou mês, conforme o idioma)
  // --- atualização de 30 s não recria a lista quando nada mudou ---
  await p3.evaluate(() => { document.querySelector('#lista-tickets .ticket-item').__marca = 1; });
  await p3.clock.runFor(31000);
  assert.equal(await p3.evaluate(() => document.querySelector('#lista-tickets .ticket-item').__marca), 1);
  await ctx3.close();
}

// --- layout responsivo e tamanhos ajustáveis ---
{
  const ctx4 = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await (await ctx4.newPage()).goto('file://' + path.resolve('test/guarda.html')); // mantém o armazenamento vivo entre aberturas
  const p4 = await nova(ctx4);
  await criarTicket(p4, { numero: '900', cliente: 'C', titulo: 'T', modulo: 'Notas', urgencia: 'Baixa' });
  const caixa = (s) => p4.locator(s).boundingBox();
  // janela deitada: lado a lado
  let l = await caixa('.coluna-lista'), d = await caixa('#detalhe');
  assert.ok(d.x >= l.x + l.width && Math.abs(d.y - l.y) < 2, 'lado a lado');
  // arrastar o divisor muda a largura e fica salvo
  const dv = await caixa('#divisor');
  await p4.mouse.move(dv.x + dv.width / 2, dv.y + dv.height / 2);
  await p4.mouse.down(); await p4.mouse.move(400, dv.y + dv.height / 2, { steps: 5 }); await p4.mouse.up();
  const larg = (await caixa('.coluna-lista')).width;
  assert.ok(Math.abs(larg - 400 + 16) < 30, 'divisor ajusta a largura: ' + larg);
  // caixa de novo andamento: arrastar o canto muda a altura e fica salva
  const ta = await caixa('#novo-andamento');
  await p4.mouse.move(ta.x + ta.width - 3, ta.y + ta.height - 3);
  await p4.mouse.down(); await p4.mouse.move(ta.x + ta.width - 3, ta.y + ta.height + 80, { steps: 5 }); await p4.mouse.up();
  const altAnd = (await caixa('#novo-andamento')).height;
  assert.ok(altAnd > ta.height + 50, 'caixa de andamento redimensionável: ' + altAnd);
  // janela em pé: um acima do outro
  await p4.setViewportSize({ width: 700, height: 1000 });
  l = await caixa('.coluna-lista'); d = await caixa('#detalhe');
  assert.ok(d.y >= l.y + l.height && Math.abs(d.x - l.x) < 2, 'empilhado');
  assert.ok(l.width > 600 && d.width > 600, 'ocupam a largura toda');
  // reabrir: tamanhos lembrados
  await p4.setViewportSize({ width: 1200, height: 800 });
  const p5 = await reabrir(p4);
  await p5.locator('#lista-tickets .ticket-item').first().click();
  assert.ok(Math.abs((await p5.locator('.coluna-lista').boundingBox()).width - larg) < 3, 'largura lembrada');
  assert.ok(Math.abs((await p5.locator('#novo-andamento').boundingBox()).height - altAnd) < 3, 'altura lembrada');
  // duplo clique no divisor volta ao padrão (46%)
  await p5.locator('#divisor').dblclick();
  const v = await p5.locator('#view-tickets').boundingBox();
  assert.ok(Math.abs((await p5.locator('.coluna-lista').boundingBox()).width - (v.width - 32) * 0.46) < 3, 'padrão restaurado');
  await ctx4.close();
}

// --- minimizar o painel de detalhes ---
{
  const ctx6 = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await (await ctx6.newPage()).goto('file://' + path.resolve('test/guarda.html'));
  const q = await nova(ctx6);
  await criarTicket(q, { numero: '501', cliente: 'C', titulo: 'T', modulo: 'Notas', urgencia: 'Baixa' });
  const larguraLista = async (pg) => (await pg.locator('.coluna-lista').boundingBox()).width;
  const antes = await larguraLista(q);
  await q.click('#detalhe .btn-recolher');
  assert.ok(await q.locator('#detalhe').isHidden());
  assert.ok(await q.locator('#barra-detalhe').isVisible());
  assert.ok(await larguraLista(q) > antes + 300, 'lista ocupa o espaço');
  // lembra ao reabrir
  const q2 = await reabrir(q);
  assert.ok(await q2.locator('#detalhe').isHidden());
  // clicar num ticket reabre o painel com ele
  await q2.locator('#lista-tickets .ticket-item').first().click();
  assert.ok(await q2.locator('#detalhe').isVisible());
  assert.match(await q2.locator('#detalhe h2').innerText(), /501/);
  // minimizar pelo estado vazio e reabrir pela barra
  await q2.click('#detalhe .btn-recolher');
  await q2.click('#barra-detalhe');
  assert.ok(await q2.locator('#detalhe').isVisible());
  assert.ok(await q2.locator('#barra-detalhe').isHidden());
  await ctx6.close();
}

// --- mensagens: cartões ajustáveis, tamanho lembrado ---
{
  const ctx5 = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  await (await ctx5.newPage()).goto('file://' + path.resolve('test/guarda.html'));
  const p6 = await nova(ctx5);
  await p6.click('#aba-mensagens');
  for (const t of ['B', 'A']) await novaMensagem(p6, 'Msg ' + t, 'linha\n'.repeat(20));
  const arrastar = async (loc, dx, dy) => {
    const c = await loc.boundingBox();
    await p6.mouse.move(c.x + c.width - 3, c.y + c.height - 3);
    await p6.mouse.down(); await p6.mouse.move(c.x + c.width - 3 + dx, c.y + c.height - 3 + dy, { steps: 6 }); await p6.mouse.up();
    return loc.boundingBox();
  };
  const cardA = await cartao(p6, 'Msg A');
  const antesB = await (await cartao(p6, 'Msg B')).boundingBox();
  const novoA = await arrastar(cardA, -150, 200);
  assert.ok(novoA.height > 300, 'cartão mais alto: ' + novoA.height);
  // o texto acompanha o cartão esticado
  const txt = await cardA.locator('.msg-texto').boundingBox();
  assert.ok(txt.height > novoA.height - 120, 'texto ocupa o cartão: ' + txt.height);
  const p7 = await reabrir(p6);
  await p7.click('#aba-mensagens');
  const cA = await (await cartao(p7, 'Msg A')).boundingBox();
  assert.ok(Math.abs(cA.width - novoA.width) < 3 && Math.abs(cA.height - novoA.height) < 3, 'tamanho do cartão lembrado ' + JSON.stringify([cA, novoA]));
  assert.ok(Math.abs((await (await cartao(p7, 'Msg B')).boundingBox()).height - antesB.height) < 3, 'outro cartão não muda');
  // duplo clique na borda do cartão volta ao padrão
  await (await cartao(p7, 'Msg A')).dblclick({ position: { x: 4, y: 4 } });
  assert.equal(await p7.locator('.mensagem.ajustado').count(), 0);
  await ctx5.close();
}

// --- modo arquivo: banner pede para escolher onde salvar ---
const ctx2 = await browser.newContext();
const p2 = await nova(ctx2, { semApi: false });
assert.match(await p2.locator('#banner').innerText(), /onde salvar/i);

assert.deepEqual(erros, []);
await browser.close();
console.log('SMOKE OK');
