import { connectDb, disconnectDb } from './db.js'
import { User, Article } from './models.js'
import { users, articles } from '../shared/seed.js'

try {
  await connectDb()
  const counts = await Promise.all([User.countDocuments(), Article.countDocuments()])
  if (counts.some(Boolean)) {
    console.info('В базе уже есть данные. Начальные материалы не добавлены; существующие записи сохранены.')
  } else {
    await User.insertMany(users)
    await Article.create(articles)
    console.info(`Добавлено авторов: ${users.length}, статей: ${articles.length}.`)
  }
} catch (error) {
  console.error('Не удалось добавить материалы.', error.message)
  process.exitCode = 1
} finally {
  await disconnectDb()
}
