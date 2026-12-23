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

// fsApi: seletores de arquivo (padrão: os do navegador; o app desktop fornece os seus, que gravam direto no disco).
export function criarStorage({ win, fsApi = win, idb = criarIdbHandles(win) }) {
  const temApi = typeof fsApi.showSaveFilePicker === 'function';
  let handle = null;
  let permitido = false;

  const lerLocal = () => {
    try {
      const t = win.localStorage.getItem(CHAVE);
      return t ? parse(t) : null;
    } catch { return null; }
  };
  const lerArquivo = async (h = handle) => {
    const texto = await (await h.getFile()).text();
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
    erroArquivo: null,
    get nomeArquivo() { return handle?.name ?? null; },

    async carregar() {
      const local = lerLocal();
      if (!temApi) return local ?? estadoVazio();
      handle = await idb.get();
      if (!handle) { s.situacao = 'sem-arquivo'; return local ?? estadoVazio(); }
      permitido = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted';
      if (!permitido) { s.situacao = 'precisa-permissao'; return local ?? estadoVazio(); }
      try {
        const doArquivo = await lerArquivo();
        s.situacao = 'arquivo'; s.erroArquivo = null;
        return maisRecente(doArquivo, local) ?? estadoVazio();
      } catch (e) {
        // Nunca gravar por cima de um arquivo que não conseguimos ler.
        permitido = false; s.situacao = 'erro-arquivo'; s.erroArquivo = e.message;
        return local ?? estadoVazio();
      }
    },

    // Grava a cópia no navegador imediatamente (síncrono). Lança se o navegador recusar.
    salvarLocal(estado) {
      const dados = { ...estado, salvoEm: new Date().toISOString() };
      win.localStorage.setItem(CHAVE, JSON.stringify(dados));
      return dados;
    },

    async salvarArquivo(dados) {
      if (handle && permitido) await gravarArquivo(JSON.stringify(dados, null, 2));
      return dados;
    },

    async salvar(estado) {
      let dados = { ...estado, salvoEm: new Date().toISOString() };
      try { dados = s.salvarLocal(estado); } catch { /* arquivo ainda é gravado */ }
      return s.salvarArquivo(dados);
    },

    async criarArquivo(estadoAtual) {
      const h = await fsApi.showSaveFilePicker({
        suggestedName: 'tickets.json',
        types: [{ description: 'Dados de tickets', accept: { 'application/json': ['.json'] } }],
      });
      await idb.set(h);
      handle = h; permitido = true;
      s.situacao = 'arquivo'; s.erroArquivo = null;
      return s.salvar(estadoAtual);
    },

    async abrirArquivo() {
      const [h] = await fsApi.showOpenFilePicker({
        types: [{ description: 'Dados de tickets', accept: { 'application/json': ['.json'] } }],
      });
      // Só troca o arquivo ativo depois de lê-lo com sucesso.
      if ((await h.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Permissão negada para o arquivo');
      const estado = (await lerArquivo(h)) ?? estadoVazio();
      await idb.set(h);
      handle = h; permitido = true;
      s.situacao = 'arquivo'; s.erroArquivo = null;
      win.localStorage.setItem(CHAVE, JSON.stringify(estado));
      return estado;
    },

    async reconectar() {
      if (!handle) return null;
      if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') return null;
      let doArquivo;
      try { doArquivo = await lerArquivo(); }
      catch (e) { permitido = false; s.situacao = 'erro-arquivo'; s.erroArquivo = e.message; throw e; }
      permitido = true;
      s.situacao = 'arquivo'; s.erroArquivo = null;
      return s.salvar(maisRecente(doArquivo, lerLocal()) ?? estadoVazio());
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
