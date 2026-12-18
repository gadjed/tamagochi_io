import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

/** версія з package.json; читаємо щоразу — після git pull сервер одразу каже нову */
const readVersion = () => (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version

/** /version.json — версія, яку зараз віддає сервер. Клієнт порівнює її зі своєю і просить оновити сторінку */
function versionFile(): Plugin {
  return {
    name: 'version-file',
    configureServer(server) {
      // git pull змінив версію — перезапускаємося, щоб і вшита в клієнт версія стала новою
      const pkg = fileURLToPath(new URL('./package.json', import.meta.url))
      server.watcher.add(pkg)
      server.watcher.on('change', (f) => { if (f === pkg) void server.restart() })
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.end(JSON.stringify({ version: readVersion() }))
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use('/version.json', (_req, res, next) => {
        res.setHeader('Cache-Control', 'no-store')
        next()
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: readVersion() }) })
    },
  }
}

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(readVersion()) },
  plugins: [versionFile()],
})
