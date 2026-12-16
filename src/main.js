import { criarStorage } from './storage.js';
import { iniciarApp } from './ui.js';

iniciarApp({ win: window, doc: document, storage: criarStorage({ win: window }) });
