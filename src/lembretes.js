// Avisos de lembretes vencidos: título da aba + notificação do sistema (se permitida).
import { situacaoLembrete } from './model.js';

export function criarAvisador({ win, doc, tituloBase, aoClicar = () => {} }) {
  const N = win.Notification;
  const avisados = new Set(); // "id|lembrete" já notificados nesta sessão

  const av = {
    get permissao() { return N ? N.permission : 'indisponivel'; },

    async pedirPermissao() {
      if (!N) return 'indisponivel';
      try { return await N.requestPermission(); } catch { return N.permission; }
    },

    verificar(tickets, agora = new Date(), { notificar = true } = {}) {
      const vencidos = tickets.filter(t => situacaoLembrete(t, agora) === 'vencido');
      doc.title = vencidos.length ? `(${vencidos.length}) ⏰ ${tituloBase}` : tituloBase;
      if (notificar && av.permissao === 'granted') {
        for (const t of vencidos) {
          const chave = t.id + '|' + t.lembrete;
          if (avisados.has(chave)) continue;
          avisados.add(chave);
          try {
            const n = new N('⏰ Retorno: #' + t.numero, {
              body: [t.cliente, t.titulo].filter(Boolean).join(' — '),
              tag: t.id,
            });
            n.onclick = () => { try { win.desktop?.focar?.(); win.focus(); } catch { /* ignora */ } aoClicar(t.id); n.close?.(); };
          } catch { /* notificação recusada pelo navegador: título já avisa */ }
        }
      }
      return vencidos.length;
    },
  };
  return av;
}
