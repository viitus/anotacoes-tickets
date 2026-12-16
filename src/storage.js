// Persistência: arquivo .json via File System Access API (Chrome/Edge/Vivaldi),
// sempre espelhado no localStorage. Sem a API, só localStorage + exportar/importar.
import { estadoVazio, validarEstado } from './model.js';

const CHAVE = 'tickets-app';

// Guarda o "handle" do arquivo no IndexedDB para reabrir sem perguntar o caminho.
export function criarIdbHandles(win) {
  const abrir = () => new Promise((ok, falha) => {
    const req = win.indexedDB.open('tickets-app', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('handles');
    req.onsuccess = () => ok(req.result);
    req.onerror = () => falha(req.error);
  });
  const op = async (modo, fn) => {
    const db = await abrir();
    return new Promise((ok, falha) => {
      const tx = db.transaction('handles', modo);
      const req = fn(tx.objectStore('handles'));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = () => falha(tx.error);
    });
  };
  return {
    get: () => op('readonly', s => s.get('arquivo')).catch(() => null),
    set: (h) => op('readwrite', s => s.put(h, 'arquivo')),
  };
}

function parse(texto) {
  let obj;
  try { obj = JSON.parse(texto); } catch { throw new Error('Arquivo de dados inválido: não é JSON'); }
  return validarEstado(obj);
}

const maisRecente = (a, b) => (!a ? b : !b ? a : (a.salvoEm || '') >= (b.salvoEm || '') ? a : b);

export function criarStorage({ win, idb = criarIdbHandles(win) }) {
  const temApi = typeof win.showSaveFilePicker === 'function';
  let handle = null;
  let permitido = false;

  const lerLocal = () => {
    try {
      const t = win.localStorage.getItem(CHAVE);
      return t ? parse(t) : null;
    } catch { return null; }
  };
  const lerArquivo = async () => {
    const texto = await (await handle.getFile()).text();
    return texto.trim() ? parse(texto) : null;
  };
  const gravarArquivo = async (texto) => {
    const w = await handle.createWritable();
    await w.write(texto);
    await w.close();
  };

  const s = {
    modo: temApi ? 'arquivo' : 'local',
    situacao: temApi ? 'sem-arquivo' : 'local',
    get nomeArquivo() { return handle?.name ?? null; },

    async carregar() {
      const local = lerLocal();
      if (!temApi) return local ?? estadoVazio();
      handle = await idb.get();
      if (!handle) { s.situacao = 'sem-arquivo'; return local ?? estadoVazio(); }
      permitido = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted';
      if (!permitido) { s.situacao = 'precisa-permissao'; return local ?? estadoVazio(); }
      s.situacao = 'arquivo';
      return maisRecente(await lerArquivo(), local) ?? estadoVazio();
    },

    async salvar(estado) {
      const dados = { ...estado, salvoEm: new Date().toISOString() };
      const texto = JSON.stringify(dados, null, 2);
      win.localStorage.setItem(CHAVE, texto);
      if (handle && permitido) await gravarArquivo(texto);
      return dados;
    },

    async criarArquivo(estadoAtual) {
      const h = await win.showSaveFilePicker({
        suggestedName: 'tickets.json',
        types: [{ description: 'Dados de tickets', accept: { 'application/json': ['.json'] } }],
      });
      handle = h; permitido = true;
      await idb.set(h);
      s.situacao = 'arquivo';
      return s.salvar(estadoAtual);
    },

    async abrirArquivo() {
      const [h] = await win.showOpenFilePicker({
        types: [{ description: 'Dados de tickets', accept: { 'application/json': ['.json'] } }],
      });
      const anterior = handle;
      handle = h;
      try {
        if ((await h.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Permissão negada para o arquivo');
        const estado = (await lerArquivo()) ?? estadoVazio();
        permitido = true;
        await idb.set(h);
        s.situacao = 'arquivo';
        win.localStorage.setItem(CHAVE, JSON.stringify(estado));
        return estado;
      } catch (e) { handle = anterior; throw e; }
    },

    async reconectar() {
      if (!handle) return null;
      if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') return null;
      permitido = true;
      s.situacao = 'arquivo';
      const estado = maisRecente(await lerArquivo(), lerLocal()) ?? estadoVazio();
      return s.salvar(estado);
    },

    exportar(estado) {
      const doc = win.document;
      const blob = new win.Blob([JSON.stringify(estado, null, 2)], { type: 'application/json' });
      const url = win.URL.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = url;
      a.download = 'tickets-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => win.URL.revokeObjectURL(url), 1000);
    },

    async importar(arquivo) {
      return parse(await arquivo.text());
    },
  };
  return s;
}
