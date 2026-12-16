# Anotações de Tickets — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Página HTML única, offline, para registrar tickets de suporte (campos, status, histórico de andamentos, busca) e mensagens padrão com Copiar.

**Architecture:** Código-fonte em módulos ES (`src/`): lógica pura de dados (`model.js`, testada com `node:test`), persistência (`storage.js`), interface (`ui.js`). `build.mjs` junta tudo num único `dist/index.html` sem dependências externas.

**Tech Stack:** HTML/CSS/JS puros; Node 18+ só para testes e build; Playwright (pré-instalado) para teste de fumaça.

**Spec:** `/home/user/docs/2026-12-16-anotacoes-tickets-design.md`

## Global Constraints
- Saída final: um único arquivo `dist/index.html`, sem requisições de rede.
- Interface em português (pt-BR); datas `dd/mm/aaaa hh:mm`.
- Módulos: `Notas`, `Protesto`, `RTDPJ`. Urgência: `Baixa`, `Média`, `Alta`, `Crítica`. Status: `Aberto`, `Retorno ao cliente`, `Fechado`.
- Formato JSON: `{ versao: 1, tickets: [], mensagens: [] }`.
- Funcionar no Vivaldi/Chrome/Edge; sem File System Access API → fallback localStorage + Exportar/Importar.

## Review Focus
1. Arquivo JSON inválido/de outra estrutura na importação → mensagem de erro, dados atuais intactos.
2. Busca com acentos/maiúsculas ("protesto" acha "Protésto", "joao" acha "João") → normalização.
3. Texto com HTML (`<script>`) em andamentos/mensagens → exibido como texto, nunca executado.
4. Permissão do arquivo negada ao reabrir → app avisa e continua com cópia local, sem perder edições.
5. Nº de ticket duplicado → aviso ao criar.

---

### Task 1: Modelo de dados (`src/model.js`)

**Files:** Create `package.json` (`"type":"module"`, script `test: node --test test/`), `src/model.js`, `test/model.test.js`

**Interfaces — Produces:**
- `MODULOS, URGENCIAS, STATUS` (arrays de strings acima)
- `estadoVazio() -> {versao:1,tickets:[],mensagens:[]}`
- `criarTicket(estado, {numero,cliente,titulo,modulo,urgencia}, agora:Date) -> {estado, ticket}`; lança `Error('Ticket já existe')` se `numero` repetido. Ticket: `{id, numero, cliente, titulo, modulo, urgencia, status:'Aberto', abertoEm:ISO, andamentos:[]}`
- `atualizarTicket(estado, id, campos) -> estado`
- `mudarStatus(estado, id, novoStatus, agora) -> estado` (adiciona andamento `"Status: X → Y"`, `auto:true`)
- `addAndamento(estado, id, texto, agora) -> estado` (andamento `{id, em:ISO, texto}`, inserido no início; texto vazio ignorado)
- `editarAndamento / removerAndamento(estado, ticketId, andId[, texto]) -> estado`
- `removerTicket(estado, id) -> estado`
- `normalizar(s) -> string` (minúsculas, sem acentos)
- `filtrar(tickets, {status?, modulo?, urgencia?, busca?}) -> tickets` ordenados por urgência (Crítica primeiro) e depois pelo andamento/abertura mais recente; `busca` casa número, cliente, título e textos de andamentos.
- `criarMensagem / atualizarMensagem / removerMensagem` (`{id, titulo, texto}`)
- `validarEstado(obj) -> estado` (lança `Error` se estrutura inválida)

Todas as funções são imutáveis (retornam novo estado).

- [ ] Step 1: testes: criar ticket (status Aberto, abertoEm), duplicado lança; mudarStatus gera andamento `"Status: Aberto → Fechado"`; addAndamento coloca no topo; filtrar por status/módulo; ordem Crítica>Alta>Média>Baixa e empate por mais recente; busca `"joao"` acha cliente `"João"` e busca acha texto de andamento; validarEstado rejeita `{}` e `{versao:1}` sem arrays; CRUD de mensagens.
- [ ] Step 2: `npm test` → FAIL
- [ ] Step 3: implementar
- [ ] Step 4: `npm test` → PASS
- [ ] Step 5: commit

### Task 2: Persistência (`src/storage.js`)

**Interfaces — Produces:** `criarStorage({win}) -> { modo:'arquivo'|'local', carregar():Promise<estado>, salvar(estado):Promise, escolherArquivo():Promise<estado>, reconectar():Promise<bool>, exportar(estado), importar(file):Promise<estado> }`
- Modo arquivo: `showSaveFilePicker`/`showOpenFilePicker`; handle salvo no IndexedDB (`tickets-app`/`handles`); `reconectar` chama `requestPermission({mode:'readwrite'})`.
- Sempre espelha em `localStorage['tickets-app']` (proteção contra falha de permissão).
- Exportar: download `tickets-backup-AAAA-MM-DD.json`. Importar usa `validarEstado`.

- [ ] Step 1: testes Node para a parte pura: serialização/espelho localStorage com `win` falso; importar JSON inválido rejeita e não altera estado.
- [ ] Step 2–4: falha → implementar → passa
- [ ] Step 5: commit

### Task 3: Interface (`src/ui.js`, `src/index.html`, `src/style.css`) + build

**Files:** Create `src/index.html`, `src/style.css`, `src/ui.js`, `src/main.js`, `build.mjs`

**Comportamento:**
- Cabeçalho: abas `Tickets` / `Mensagens padrão`, busca, `+ Novo`, menu de dados (Escolher arquivo, Exportar backup, Importar), indicador "Salvo ✓ / Salvando…".
- Tickets: sub-abas `Abertos (n) | Retorno ao cliente (n) | Fechados (n) | Todos`; filtros Módulo/Urgência; linhas com badge colorido de urgência (Baixa cinza, Média azul, Alta laranja, Crítica vermelho), `#numero`, cliente — título, módulo, "Último: data texto".
- Painel do ticket: campos editáveis, botões de status, textarea "Novo andamento" (Ctrl+Enter salva), linha do tempo (editar/excluir andamento), excluir ticket com `confirm`.
- Mensagens: lista com busca; Copiar (`navigator.clipboard.writeText`, feedback "Copiado!"), Editar, Excluir, Nova.
- Todo texto do usuário renderizado via `textContent` (nunca `innerHTML`).
- Primeira abertura sem arquivo: banner "Escolha onde salvar seus dados" (modo arquivo) ou aviso de modo local com lembrete de exportar.
- `build.mjs`: inlines CSS e JS (concatena módulos removendo import/export, ou usa `<script type="module">` com conteúdo unificado) → `dist/index.html`.

- [ ] Step 1: teste de fumaça Playwright `test/smoke.mjs` (abre `dist/index.html`, modo local): criar ticket, adicionar andamento, mudar para Fechado, aparece em Fechados com 2 andamentos; buscar por cliente; criar mensagem e Copiar; andamento `<b>x</b>` aparece literal; recarregar mantém dados.
- [ ] Step 2: rodar → FAIL
- [ ] Step 3: implementar UI e build
- [ ] Step 4: `node build.mjs && node test/smoke.mjs` → PASS; screenshot para conferência visual
- [ ] Step 5: commit

### Task 4: Entrega
- [ ] README curto em pt-BR (como abrir, onde ficam os dados, backup, como virar app no futuro).
- [ ] Copiar `dist/index.html` para `/home/user/anotacoes-tickets.html` e enviar ao usuário.
