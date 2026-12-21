import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'

const root = resolve(import.meta.dirname, '../docs')
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' }
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)
    const path = resolve(root, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname))
    if (!path.startsWith(root + sep) || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404).end('Not found')
      return
    }
    const content = await readFile(path)
    res.writeHead(200, { 'Content-Type': mime[extname(path)] ?? 'application/octet-stream', 'Content-Length': content.length })
    res.end(req.method === 'HEAD' ? undefined : content)
  } catch {
    res.writeHead(404).end('Not found')
  }
})
server.listen(4173, '127.0.0.1', () => console.log('Демоверсия: http://127.0.0.1:4173'))
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? 'Порт 4173 уже занят. Закройте предыдущий просмотр.' : error.message)
  process.exitCode = 1
})
