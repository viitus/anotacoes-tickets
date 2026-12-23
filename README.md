# Anotações de Tickets

App pessoal para anotar tickets de suporte (Notas, Protesto, RTDPJ) e guardar mensagens padrão.

## Como usar
1. Abra `anotacoes-tickets.html` no Vivaldi (ou Chrome/Edge) — duplo clique ou arraste para o navegador.
2. Na primeira vez, clique em **Criar arquivo novo** e salve `tickets.json` numa pasta sua (ex.: Documentos).
   A partir daí, tudo é salvo automaticamente nesse arquivo.
3. Ao reabrir, se o navegador pedir, clique em **Reconectar arquivo** (é uma permissão de segurança do navegador).

Dica: salve o HTML nos favoritos do navegador para abrir rápido.

## Atalhos
- `Ctrl+Enter` — adiciona o andamento
- `/` — vai para a busca
- Botão 🌙/☀️ no topo — alterna o modo noturno (a escolha fica salva)

## Lembretes e notificações
- No ticket, clique no link discreto **definir lembrete** ao lado dos status (data/hora ou atalhos `Hoje 17h`, `Amanhã 9h`, `+2 dias` — finais de semana são pulados). Com lembrete definido, aparece só a etiqueta; clique nela para alterar ou no × para limpar.
- Lembretes vencidos sobem para o topo, aparecem no botão vermelho `N vencidos` e no título da aba: `(N) ⏰ …`.
- **Dados → Ativar notificações** para receber o aviso do Windows na hora (com o app aberto, ex.: em aba fixa).
- Fechar o ticket apaga o lembrete.

## Resumo e histórico
- **📋 Copiar resumo** copia número, cliente, status e histórico, pronto para colar no chat ou e-mail.
- Acima do histórico: `↓ Recentes primeiro` / `↑ Antigos primeiro` (vale também para o resumo; a escolha fica salva).

## Cores
- Urgência: Baixa verde, Média amarela, Alta vermelha, Urgente preta (backups antigos com "Crítica" viram "Urgente").
- Status: Abertos azul, Retorno roxo, Fechados cinza. A aba ativa fica preenchida com a cor e o fundo da página ganha um tom dela.

## Tela e tamanhos
- Com a janela mais alta que larga (ex.: navegador dividido na vertical), a lista fica em cima e as anotações embaixo.
- O botão › no canto do painel de detalhes minimiza o painel para uma barra fina (a lista ocupa o espaço). Clique na barra ou em qualquer ticket para reabrir. O app lembra se estava minimizado.
- Arraste a barra entre a lista e as anotações para ajustar o tamanho; duplo clique volta ao padrão. Também dá para usar as setas com a barra selecionada.
- Na aba Mensagens, clique no título ou no texto de um cartão e digite: salva ao clicar fora, e Esc desfaz. "+ Nova mensagem" cria um cartão vazio no início (se ficar vazio, some).
- Cada cartão estica pelo canto inferior direito (altura e largura) e guarda seu tamanho; duplo clique na borda do cartão volta ao padrão.
- A caixa de novo andamento e a de edição podem ser esticadas pelo canto inferior direito; a altura da caixa de novo andamento fica lembrada.

## App desktop para Windows
- Baixe o `.exe` portátil na página **Releases** do repositório e abra: não precisa instalar.
- Na primeira vez o Windows pode avisar "O Windows protegeu o computador" (o app não tem assinatura digital paga): **Mais informações → Executar assim mesmo**.
- O app grava direto no `tickets.json` que você escolher (Dados → Criar/Abrir arquivo de dados) e lembra o arquivo; não pede permissão a cada vez.
- Para usar os dados que já tem, abra o mesmo `tickets.json`. Não use o app e a página do navegador ao mesmo tempo no mesmo arquivo.
- Para gerar uma nova versão: aumente `version` em `desktop/package.json` e envie uma tag `vX.Y.Z`; o GitHub Actions gera o `.exe` e publica em Releases. Localmente: `cd desktop && npm install && npm run dist:win`.

## Seus dados
- Ficam no `tickets.json` e também numa cópia dentro do navegador.
- **Dados → Exportar backup** baixa uma cópia datada. Faça de vez em quando.
- **Dados → Importar backup** restaura uma cópia.

## Para desenvolvedores
- Código em `src/`; `npm test` (testes de lógica), `npm run smoke` (gera `dist/index.html` e testa no navegador).
- Para virar app desktop no futuro: empacotar `dist/index.html` com Tauri ou Electron — o código não precisa mudar
  (só a camada `src/storage.js`, se quiser gravar direto no disco sem a API do navegador).
