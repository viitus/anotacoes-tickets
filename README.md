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

## Seus dados
- Ficam no `tickets.json` e também numa cópia dentro do navegador.
- **Dados → Exportar backup** baixa uma cópia datada. Faça de vez em quando.
- **Dados → Importar backup** restaura uma cópia.

## Para desenvolvedores
- Código em `src/`; `npm test` (testes de lógica), `npm run smoke` (gera `dist/index.html` e testa no navegador).
- Para virar app desktop no futuro: empacotar `dist/index.html` com Tauri ou Electron — o código não precisa mudar
  (só a camada `src/storage.js`, se quiser gravar direto no disco sem a API do navegador).
