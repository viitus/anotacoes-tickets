# Lembrete, Copiar resumo e ordem do histórico — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lembretes com aviso (lista, título da aba, notificação do Windows), botão Copiar resumo e alternância da ordem do histórico.

**Architecture:** Regras puras em `src/model.js` (testadas com node:test); avisos em novo módulo `src/lembretes.js` (DOM/Notification injetados, testável com fakes); UI em `src/ui.js`; `build.mjs` passa a incluir `lembretes.js`.

**Tech Stack:** JS puro; node:test; Playwright (smoke).

**Spec:** `docs/2026-12-16-lembrete-resumo-design.md`

## Global Constraints
- Título base da aba: `Anotações de Tickets`; com vencidos: `(N) ⏰ Anotações de Tickets`.
- Atalhos: `Hoje 17h`, `Amanhã 9h`, `+2 dias`, `Limpar`; "Amanhã 9h" e "+2 dias" contam só dias úteis (seg–sex).
- Ordem do histórico: `recentes` (padrão) | `antigos`, salva em `localStorage['tickets-app-ordem']`.
- Verificação de lembretes a cada 30 s e ao carregar. Permissão de notificação só por clique do usuário.

## Review Focus
1. "Hoje 17h" clicado depois das 17h → não pode criar lembrete já vencido sem querer: retorna agora + 1 h.
2. Sexta-feira → "Amanhã 9h" vira segunda 9h; "+2 dias" na quinta → segunda.
3. Mesmo lembrete não notifica de novo a cada 30 s; se o lembrete for alterado, pode notificar de novo.
4. Notification indisponível ou negada → nada quebra; título da aba continua avisando.
5. Dados antigos sem `lembrete` ou com valor inválido → tratados como sem lembrete.

---

### Task 1: Regras no modelo

**Files:** Modify `src/model.js`, `test/model.test.js`

**Interfaces — Produces:**
- `definirLembrete(estado, id, iso: string|null) -> estado` (iso inválido → lança `Error('Data inválida')`)
- `mudarStatus`: ao ir para `Fechado`, `lembrete = null`
- `atalhoLembrete(tipo: 'hoje17'|'amanha9'|'mais2', agora: Date) -> Date`
- `situacaoLembrete(ticket, agora: Date) -> 'vencido'|'hoje'|'futuro'|null`
- `filtrar(tickets, { ..., vencidos?: boolean }, agora = new Date())`: vencidos primeiro (lembrete mais antigo antes), depois regra atual; `vencidos:true` mantém só vencidos
- `ordenarAndamentos(andamentos, ordem: 'recentes'|'antigos') -> andamentos` (por `em`)
- `resumoTicket(ticket, ordem) -> string` no formato do spec (`Cliente:`/`Módulo:`… omitidos se vazios; datas `dd/mm/aaaa hh:mm`; linha `Lembrete: …` se houver)
- `validarEstado`: `lembrete` inválido → `null`
- `fmtData(iso) -> string` exportado (UI passa a usar)

- [ ] Step 1: testes — hoje17 às 10h → hoje 17:00; às 18h → 19:00; amanha9 numa sexta → segunda 09:00; mais2 numa quinta → segunda 09:00; situacao vencido/hoje/futuro/null; Fechado limpa lembrete; filtrar põe vencido acima de Crítica sem lembrete; `vencidos:true`; resumo com histórico em ambas as ordens e sem linha "Cliente:" quando vazio; validarEstado lembrete `'x'` → null.
- [ ] Step 2: `npm test` → FAIL
- [ ] Step 3: implementar
- [ ] Step 4: `npm test` → PASS
- [ ] Step 5: commit

### Task 2: Avisador (`src/lembretes.js`)

**Interfaces — Produces:** `criarAvisador({ win, doc, tituloBase, aoClicar(id) }) -> { verificar(tickets, agora): number, pedirPermissao(): Promise<string>, get permissao(): 'granted'|'denied'|'default'|'indisponivel' }`
- `verificar` define `doc.title` e cria `new win.Notification('⏰ Retorno: #num', { body: cliente — título, tag: id })` para cada vencido ainda não avisado (chave `id|lembrete`); `onclick` → `win.focus()` + `aoClicar(id)`. Retorna nº de vencidos.

- [ ] Step 1: testes com fakes: título com/sem vencidos; notifica 1x por chave; re-notifica se lembrete muda; sem `Notification` ou permissão `denied` → sem erro, título ok; clique chama aoClicar.
- [ ] Step 2–4: FAIL → implementar → PASS
- [ ] Step 5: commit

### Task 3: Interface + build

**Files:** Modify `src/ui.js`, `src/index.html`, `src/style.css`, `build.mjs`, `test/smoke.mjs`, `README.md`

- Detalhe: bloco "Lembrete" (input `datetime-local` `name=lembrete` + botões `.atalho-lembrete[data-tipo]` + `Limpar`); classe `.destaque` no bloco quando status = `Retorno ao cliente` e sem lembrete; botão `#btn-copiar-resumo`; botões `.btn-ordem[data-ordem]` acima da timeline.
- Lista: etiqueta `.etq-lembrete.vencido|hoje|futuro` (`⏰ venceu há 2h` / `⏰ hoje 15:00` / `⏰ 18/12 09:00`).
- Topo: `#btn-vencidos` (`⏰ N vencidos`, oculto se 0; alterna filtro `ui.soVencidos`, que força aba Todos).
- Menu Dados: `#btn-notificacoes` "Ativar notificações" (desabilitado e com texto do estado se granted/indisponível).
- `setInterval(30 s)` → `avisador.verificar` + atualizar lista/contador.

- [ ] Step 1: smoke — definir lembrete passado via input → etiqueta vencido, `#btn-vencidos` "1", título começa com "(1) ⏰"; clique em `#btn-vencidos` mostra só ele; atalho `amanha9` → etiqueta futuro/hoje e título sem "(N)"; Fechado remove etiqueta; Copiar resumo → texto começa com "Ticket #" e contém "Histórico:"; `.btn-ordem[data-ordem=antigos]` inverte a timeline e persiste após reload.
- [ ] Step 2: FAIL
- [ ] Step 3: implementar
- [ ] Step 4: `npm test && npm run smoke` → PASS; screenshot conferido
- [ ] Step 5: atualizar `anotacoes-tickets.html` e README; commit
