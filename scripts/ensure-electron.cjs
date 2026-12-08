// Electron 45+ no longer downloads its binary during `npm install` (and npm 12
// blocks install scripts anyway). Requiring the package downloads it on first
// use, which electron-vite doesn't do on its own.
try {
  require('electron')
} catch (err) {
  console.error(err.message)
  process.exit(1)
}
