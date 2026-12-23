// Processo principal do app desktop (Electron): abre a janela e grava o arquivo de dados no disco.
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

// Testes automáticos usam uma pasta de configuração temporária.
if (process.env.ANOTACOES_USERDATA) app.setPath('userData', process.env.ANOTACOES_USERDATA);
app.setAppUserModelId('io.github.viitus.anotacoes-tickets'); // necessário para notificações no Windows

// Só uma janela: abrir o app de novo traz a janela existente para frente.
const primeiraInstancia = app.requestSingleInstanceLock();

let janela = null;
const configPath = () => path.join(app.getPath('userData'), 'config.json');
const lerConfig = () => { try { return JSON.parse(fs.readFileSync(configPath(), 'utf8')); } catch { return {}; } };
const gravarConfig = (c) => fs.writeFileSync(configPath(), JSON.stringify(c, null, 2));

function mostrar() {
  if (!janela) return;
  if (janela.isMinimized()) janela.restore();
  janela.show(); janela.focus();
}

function criarJanela() {
  const cfg = lerConfig();
  const pos = cfg.janela || { width: 1400, height: 900 };
  janela = new BrowserWindow({
    ...pos,
    minWidth: 480, minHeight: 400,
    title: 'Anotações de Tickets',
    icon: path.join(__dirname, 'icone.png'),
    autoHideMenuBar: true,
    backgroundColor: '#15181e',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  if (cfg.maximizada) janela.maximize();
  janela.removeMenu();
  janela.loadFile(path.join(__dirname, 'app', 'index.html'));
  // Links externos abrem no navegador, nunca dentro do app.
  janela.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  janela.webContents.on('will-navigate', (ev) => ev.preventDefault());
  // Lembra tamanho/posição da janela.
  janela.on('close', () => {
    const c = lerConfig();
    c.maximizada = janela.isMaximized();
    if (!c.maximizada) c.janela = janela.getBounds();
    try { gravarConfig(c); } catch { /* ignora */ }
  });
  janela.on('closed', () => { janela = null; });
}

// --- arquivo de dados (o app guarda só o caminho; o conteúdo fica no .json escolhido) ---
const filtros = [{ name: 'Dados de tickets', extensions: ['json'] }];
ipcMain.handle('arquivo:escolher-novo', async () => {
  const r = await dialog.showSaveDialog(janela, { title: 'Criar arquivo de dados', defaultPath: path.join(app.getPath('documents'), 'tickets.json'), filters: filtros });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle('arquivo:escolher-existente', async () => {
  const r = await dialog.showOpenDialog(janela, { title: 'Abrir arquivo de dados', properties: ['openFile'], filters: filtros });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('arquivo:ler', async (_e, p) => (fs.existsSync(p) ? fs.promises.readFile(p, 'utf8') : ''));
ipcMain.handle('arquivo:gravar', async (_e, p, texto) => {
  // Grava num temporário e troca: um desligamento no meio não corrompe o arquivo.
  const tmp = p + '.tmp';
  await fs.promises.writeFile(tmp, texto, 'utf8');
  await fs.promises.rename(tmp, p);
});
ipcMain.handle('config:arquivo', () => lerConfig().arquivo || null);
ipcMain.handle('config:definir-arquivo', (_e, p) => { const c = lerConfig(); c.arquivo = p; gravarConfig(c); });
ipcMain.on('janela:focar', mostrar);

app.on('second-instance', mostrar);
if (!primeiraInstancia) app.quit();
else app.whenReady().then(criarJanela);
app.on('window-all-closed', () => app.quit());
