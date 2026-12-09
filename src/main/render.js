import { BrowserWindow, session } from 'electron'
import { USER_AGENT, ACCEPT_LANGUAGE } from './sources/http.js'

// Opens a page in an invisible window so its JavaScript runs (like in
// Chrome), then returns the finished HTML. Used only as a fallback for
// careers sites that don't show their jobs in plain HTML.

const TIMEOUT_MS = 25000
const SETTLE_MS = 2500 // time for scripts to fetch and draw the job list
const MAX_PARALLEL = 2

let active = 0
const waiting = []
const acquire = () => (active < MAX_PARALLEL ? (active++, Promise.resolve()) : new Promise((r) => waiting.push(r)))
const release = () => (waiting.length ? waiting.shift()() : active--)

let readerSession
function getSession() {
  if (readerSession) return readerSession
  // Separate in-memory session: no cookies shared with the app, nothing saved.
  readerSession = session.fromPartition('job-reader')
  readerSession.setUserAgent(USER_AGENT, ACCEPT_LANGUAGE)
  readerSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  readerSession.on('will-download', (event) => event.preventDefault())
  return readerSession
}

export async function renderPage(url) {
  await acquire()
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    webPreferences: { session: getSession(), sandbox: true, contextIsolation: true, images: false, backgroundThrottling: false }
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.setAudioMuted(true)
  try {
    await Promise.race([
      win.loadURL(url, { userAgent: USER_AGENT, extraHeaders: `Accept-Language: ${ACCEPT_LANGUAGE}\n` }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('page took too long to load')), TIMEOUT_MS))
    ])
    await new Promise((r) => setTimeout(r, SETTLE_MS))
    // Scroll once so lazy-loaded lists render, then give them a moment.
    await win.webContents.executeJavaScript('window.scrollTo(0, document.body.scrollHeight)', true).catch(() => {})
    await new Promise((r) => setTimeout(r, 800))
    const text = await win.webContents.executeJavaScript('document.documentElement.outerHTML', true)
    return { text, url: win.webContents.getURL() || url }
  } finally {
    if (!win.isDestroyed()) win.destroy()
    release()
  }
}
