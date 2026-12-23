import { criarStorage } from './storage.js';
import { iniciarApp } from './ui.js';

// No app desktop (Electron), window.desktop grava o arquivo direto no disco e lembra o caminho.
const desktop = window.desktop;
const storage = desktop ? criarStorage({ win: window, fsApi: desktop, idb: desktop.handles }) : criarStorage({ win: window });
iniciarApp({ win: window, doc: document, storage });
