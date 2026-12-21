import { MongoBinary } from 'mongodb-memory-server-core'
import { binary } from '../server/db.js'

console.info('Подготовка локальной MongoDB. При первом запуске дождитесь окончания загрузки.')
await MongoBinary.getPath(binary)
console.info('MongoDB готова. Запустите npm test.')
