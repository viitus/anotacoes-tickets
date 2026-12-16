# App de Anotações de Tickets — Design

## Por quê
Analista de suporte (módulos Notas, Protesto, RTDPJ) hoje anota tickets no Notepad++ em 4 janelas
(abertos, fechados, retorno ao cliente, mensagens padrão). Problemas:
- difícil achar tickets antigos e ver o histórico;
- mudar de "janela" exige Ctrl+X / Ctrl+V;
- tudo em linhas soltas, sem distinguir urgência, cliente, título, último andamento.

## Objetivos
- Cada ticket é um registro com campos; mudar status é um clique (o registro não se move manualmente).
- Histórico de andamentos datado por ticket.
- Busca rápida em tudo (incl. tickets fechados e texto dos andamentos).
- Biblioteca de mensagens padrão com botão Copiar.

## Não-objetivos
- Sincronização entre aparelhos, acesso de casa/celular, multiusuário.
- Integração com a ferramenta oficial de tickets.
- Variáveis/categorias nas mensagens padrão (são ~5 textos fixos).

## Anti-objetivos
- Perder dados (arquivo corrompido, limpeza do navegador).
- Ficar mais lento que o Notepad++ para registrar um andamento rápido.

## Restrições
- Roda no PC do trabalho, navegador Vivaldi (Chromium). Dados ficam só na máquina.
- Deve poder evoluir para app stand-alone (Tauri/Electron) sem reescrita.

## Abordagens consideradas
- **A) Página HTML única no navegador, dados em arquivo .json local** — ESCOLHIDA. Zero instalação,
  fácil de manter, dados visíveis num arquivo; empacotável depois.
- B) App desktop (.exe) com banco local — mais trabalho de build/atualização, sem ganho real hoje.
- C) Python + servidor local — exige Python e iniciar servidor; atrito sem benefício.

## Design

### Ticket
| Campo | Valores |
|---|---|
| Nº do ticket | texto (obrigatório) |
| Cliente | texto |
| Título | texto |
| Módulo | Notas / Protesto / RTDPJ |
| Urgência | Baixa / Média / Alta / Crítica (cor por nível) |
| Status | Aberto / Retorno ao cliente / Fechado |
| Data de abertura | automática (editável) |
| Andamentos | lista {data/hora automática, texto}; mais recente no topo |

Mudança de status gera um andamento automático ("Status: Aberto → Fechado"), para o histórico ficar completo.

### Tela (esboço)
```
┌──────────────────────────────────────────────────────────────────────┐
│ [Tickets] [Mensagens padrão]        🔍 buscar...        [+ Novo]     │
├──────────────────────────────────────────────────────────────────────┤
│ Abas: Abertos (7) | Retorno ao cliente (3) | Fechados (120) | Todos  │
│ Filtros: Módulo [Todos ▾]  Urgência [Todas ▾]                        │
├──────────────────────────────────────────────────────────────────────┤
│ ● CRÍTICA #48213  Cartório X — Erro ao emitir nota   [Notas]         │
│   Último: 16/12 14:30 Enviei log para o N2                           │
│ ● ALTA    #48190  Cartório Y — Troca de servidor     [Protesto]      │
│   Último: 15/12 09:10 Agendado para 18/12                            │
└──────────────────────────────────────────────────────────────────────┘
Clique abre o painel do ticket: campos editáveis, botões de status,
caixa "Novo andamento" (Ctrl+Enter salva) e linha do tempo.
```
Lista ordenada por urgência e, depois, pelo andamento mais recente.

### Mensagens padrão
Lista com título + texto; botões Copiar, Editar, Excluir; "+ Nova mensagem". Busca simples.

### Armazenamento (calls do builder)
- Principal: File System Access API — usuário escolhe/cria `tickets.json` uma vez; app reabre o arquivo
  (handle guardado no IndexedDB; pede permissão ao abrir) e grava automaticamente a cada alteração.
- Fallback (API indisponível): localStorage + botões Exportar/Importar JSON.
- Sempre: botão "Exportar backup" (baixa cópia datada).
- JSON com campo `versao` para migrações futuras.

### Técnica
- Um único `index.html` com CSS e JS embutidos, sem dependências externas nem internet.
- Lógica de dados separada da interface (facilita testes e empacotar como app depois).

## Fica a cargo do builder
Visual (cores, tipografia), atalhos de teclado adicionais, confirmação ao excluir, editar/excluir andamentos.
