import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import { User, Article } from './models.js'

mongoose.set('maxTimeMS', 5000)
export const binary = { version: '7.0.50', downloadDir: resolve('.local/bin') }
let mongo

export async function connectDb({ test = false } = {}) {
  let uri = 'mongodb://127.0.0.1:27070/hw70_zenith'
  if (test || !process.argv.includes('--docker')) {
    process.env.MONGOMS_RUNTIME_DOWNLOAD = 'false'
    const dbPath = test ? undefined : resolve('.local/data')
    if (dbPath)
      await mkdir(dbPath, { recursive: true })
    const args = ['--wiredTigerCacheSizeGB', '0.256']
    if (process.platform !== 'win32')
      args.push('--nounixsocket')
    mongo = await MongoMemoryServer.create({
      binary, instance: { ip: '127.0.0.1', dbPath, args, launchTimeout: 60000 }
    })
    uri = mongo.getUri(test ? 'hw70_test' : 'hw70_zenith')
  }
  await mongoose.connect(uri, {
    directConnection: true,
    maxPoolSize: 4, minPoolSize: 0, maxIdleTimeMS: 30000,
    serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000, socketTimeoutMS: 10000
  })
  await Promise.all([User.createCollection(), Article.createCollection()])
  await Promise.all([User.createIndexes(), Article.createIndexes()])
}

export async function disconnectDb() {
  try {
    await mongoose.disconnect()
  } finally {
    await mongo?.stop()
  }
}
