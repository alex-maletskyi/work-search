import { BrowserWindow, session } from 'electron'
import { USER_AGENT, ACCEPT_LANGUAGE } from './sources/http.js'

// Opens a page in an invisible window so its JavaScript runs (like in
// Chrome), then returns the finished HTML. Used only as a fallback for
// careers sites that don't show their jobs in plain HTML.
// With { captureJson: true } it also returns the JSON responses the page
// loaded in the background (its job search results, usually), read through
// Chrome's DevTools protocol.

const TIMEOUT_MS = 25000
const SETTLE_MS = 2500 // time for scripts to fetch and draw the job list
const MAX_PARALLEL = 2
const MAX_JSON = 40 // responses kept per page
const MAX_JSON_BYTES = 5 * 1024 * 1024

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

// Records XHR/fetch JSON responses: { url, method, postData, headers, body }.
async function captureJson(webContents) {
  const dbg = webContents.debugger
  const requests = new Map()
  const done = []
  try {
    dbg.attach('1.3')
    await dbg.sendCommand('Network.enable', { maxResourceBufferSize: MAX_JSON_BYTES, maxTotalBufferSize: MAX_JSON_BYTES * 4 })
  } catch {
    return () => Promise.resolve([])
  }
  dbg.on('message', (_event, method, params) => {
    if (method === 'Network.requestWillBeSent') {
      if (params.type !== 'XHR' && params.type !== 'Fetch') return
      const { url, method: verb, postData, hasPostData, headers } = params.request
      requests.set(params.requestId, { url, method: verb, postData, hasPostData, headers })
    } else if (method === 'Network.responseReceived') {
      const r = requests.get(params.requestId)
      if (!r) return
      if (params.response.status >= 400 || !/json/i.test(params.response.mimeType || '')) requests.delete(params.requestId)
      else r.ok = true
    } else if (method === 'Network.loadingFinished') {
      const r = requests.get(params.requestId)
      if (!r?.ok || done.length >= MAX_JSON || params.encodedDataLength > MAX_JSON_BYTES) return
      const id = params.requestId
      done.push(
        (async () => {
          const { body, base64Encoded } = await dbg.sendCommand('Network.getResponseBody', { requestId: id })
          if (r.hasPostData && r.postData == null) {
            r.postData = (await dbg.sendCommand('Network.getRequestPostData', { requestId: id }).catch(() => ({}))).postData
          }
          const text = base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body
          return { url: r.url, method: r.method, postData: r.postData ?? null, headers: r.headers || {}, body: text }
        })().catch(() => null)
      )
    }
  })
  return async () => {
    const out = (await Promise.all(done)).filter(Boolean)
    try {
      dbg.detach()
    } catch {
      // already gone
    }
    return out
  }
}

export async function renderPage(url, { captureJson: wantJson = false } = {}) {
  await acquire()
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    webPreferences: { session: getSession(), sandbox: true, contextIsolation: true, images: false, backgroundThrottling: false }
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.setAudioMuted(true)
  let collectJson = null
  try {
    if (wantJson) {
      // DevTools commands wait for a page to exist, so start from a blank one.
      await win.loadURL('about:blank')
      collectJson = await captureJson(win.webContents)
    }
    await Promise.race([
      win.loadURL(url, { userAgent: USER_AGENT, extraHeaders: `Accept-Language: ${ACCEPT_LANGUAGE}\n` }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('page took too long to load')), TIMEOUT_MS))
    ])
    await new Promise((r) => setTimeout(r, SETTLE_MS))
    // Scroll once so lazy-loaded lists render, then give them a moment.
    await win.webContents.executeJavaScript('window.scrollTo(0, document.body.scrollHeight)', true).catch(() => {})
    await new Promise((r) => setTimeout(r, 800))
    const text = await win.webContents.executeJavaScript('document.documentElement.outerHTML', true)
    const json = collectJson ? await collectJson() : undefined
    return { text, url: win.webContents.getURL() || url, json }
  } finally {
    if (!win.isDestroyed()) win.destroy()
    release()
  }
}
