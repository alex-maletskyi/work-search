import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { createStore } from './store.js'
import { createHandlers } from './ipc.js'
import { setPageRenderer } from './sources/webpage.js'
import { renderPage } from './render.js'

function isSafeUrl(url) {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol)
  } catch {
    return false
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    title: 'Work Hunt',
    backgroundColor: '#f6f7f9',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.mjs'),
      contextIsolation: true,
      sandbox: false
    }
  })

  // Links in job ads open in the real browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeUrl(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  const store = createStore(app.getPath('userData'))
  setPageRenderer(renderPage)
  const handlers = createHandlers(store)
  for (const [channel, fn] of Object.entries(handlers)) {
    ipcMain.handle(channel, (_event, arg) => fn(arg))
  }
  ipcMain.handle('open:external', (_event, url) => {
    if (isSafeUrl(url)) return shell.openExternal(url)
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
