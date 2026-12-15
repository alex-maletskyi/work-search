import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Short fingerprint of the main-process code. Saved website results made
// with different code are dropped at the next scan (see scan.js).
function codeVersion(dirs = ['src/main', 'src/shared']) {
  const hash = createHash('sha1')
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = join(dir, entry.name)
      if (entry.isDirectory()) walk(file)
      else hash.update(file).update(readFileSync(file))
    }
  }
  dirs.forEach(walk)
  return hash.digest('hex').slice(0, 12)
}

export default defineConfig({
  main: {
    define: { __CODE_VERSION__: JSON.stringify(codeVersion()) }
  },
  preload: {},
  renderer: {
    root: resolve('src/renderer'),
    plugins: [react()]
  }
})
