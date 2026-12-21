import { existsSync } from 'node:fs'
import { createApp } from './app.js'
import { connectDb, disconnectDb } from './db.js'

if (existsSync('.env'))
  process.loadEnvFile('.env')
const port = Number(process.env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('PORT должен быть целым числом от 1 до 65535')
try {
  await connectDb()
  const server = createApp().listen(port, '127.0.0.1', () => console.info(`Зенит: http://127.0.0.1:${port}`))
  server.on('error', async error => {
    console.error(error.code === 'EADDRINUSE' ? 'Порт занят. Измените PORT в .env.' : 'Не удалось запустить HTTP-сервер.')
    await disconnectDb()
    process.exitCode = 1
  })
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      server.close(async () => { await disconnectDb() })
      server.closeIdleConnections()
    })
  }
} catch (error) {
  console.error('Не удалось запустить локальный сервер.', error.message)
  await disconnectDb()
  process.exitCode = 1
}
