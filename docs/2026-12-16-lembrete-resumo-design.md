# Lembrete de retorno, Copiar resumo e ordem do histórico — design curto

## Por quê
Analista deixa o app aberto o dia todo em aba fixa. Precisa não esquecer de voltar aos tickets
(principalmente os em "Retorno ao cliente") e repassar o caso rápido (N2, e-mail).

## Abordagem
Única sensata: tudo dentro do app existente (campo novo no ticket + verificação a cada 30 s enquanto a página está aberta).
Alternativas descartadas: notificação com o app fechado exige programa instalado/serviço (fora do escopo atual).

## Lembrete
- Campo `lembrete` (ISO ou null) no ticket; editável no detalhe (data e hora) + atalhos `Hoje 17h`, `Amanhã 9h`, `+2 dias`, `Limpar`.
  "Amanhã 9h"/"+2 dias" pulam sábado e domingo (call do builder: dias úteis).
- Ao mudar para "Retorno ao cliente", atalhos ficam destacados. Ao mudar para "Fechado", lembrete é apagado.
- Lista: vencidos sobem ao topo (antes da urgência) com etiqueta vermelha `⏰ venceu há 2h`; os de hoje com `⏰ hoje 15:00`; futuros `⏰ 18/12 09:00`.
- Topo: contador `⏰ N vencidos` (só aparece se N>0); clique mostra só os vencidos (aba Todos + filtro); clicar de novo desfaz.
- Avisos quando um lembrete vence (checagem a cada 30 s e ao abrir):
  - notificação do Windows (Notification API; permissão pedida pelo botão "Ativar notificações" no banner/menu, nunca sozinha);
    clique na notificação foca a aba e abre o ticket; cada lembrete notifica uma vez por sessão;
  - título da aba vira `(2) ⏰ Anotações de Tickets` (aba fixa mostra o alerta mesmo sem notificação);
  - fallback se notificação estiver bloqueada: só título + destaque na lista.

## Copiar resumo
Botão **Copiar resumo** no detalhe; texto:
```
Ticket #48213 — Erro ao emitir nota
Cliente: Cartório X | Módulo: Notas | Urgência: Crítica | Status: Aberto
Aberto em: 16/12/2026 14:30

Histórico:
16/12/2026 14:30 - Enviei log para o N2
```
Campos vazios são omitidos. Segue a ordem escolhida para o histórico (abaixo).

## Ordem do histórico
Dois botões discretos acima da linha do tempo: `↓ Recentes primeiro` / `↑ Antigos primeiro`.
Vale para todos os tickets e para o resumo; escolha lembrada (localStorage), padrão "Recentes primeiro".

## Não-objetivos
Alerta com o app fechado; lembretes recorrentes; som.
