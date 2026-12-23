// Ponte entre a página e o disco: imita os "handles" de arquivo do navegador,
// mas lê e grava o .json direto no disco (sem pedidos de permissão).
const { contextBridge, ipcRenderer } = require('electron');
const path = require('node:path');

function handle(p) {
  return {
    name: path.basename(p),
    caminho: p,
    queryPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    getFile: async () => { const texto = await ipcRenderer.invoke('arquivo:ler', p); return { text: async () => texto }; },
    createWritable: async () => {
      let buf = '';
      return { write: async (t) => { buf += t; }, close: async () => ipcRenderer.invoke('arquivo:gravar', p, buf) };
    },
  };
}
const cancelado = () => { const e = new Error('Cancelado'); e.name = 'AbortError'; return e; };

contextBridge.exposeInMainWorld('desktop', {
  showSaveFilePicker: async () => { const p = await ipcRenderer.invoke('arquivo:escolher-novo'); if (!p) throw cancelado(); return handle(p); },
  showOpenFilePicker: async () => { const p = await ipcRenderer.invoke('arquivo:escolher-existente'); if (!p) throw cancelado(); return [handle(p)]; },
  handles: {
    get: async () => { const p = await ipcRenderer.invoke('config:arquivo'); return p ? handle(p) : null; },
    set: async (h) => ipcRenderer.invoke('config:definir-arquivo', h.caminho),
  },
  focar: () => ipcRenderer.send('janela:focar'),
});
