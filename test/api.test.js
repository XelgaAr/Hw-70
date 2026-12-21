import assert from 'node:assert/strict'
import { before, after, beforeEach, test } from 'node:test'
import { once } from 'node:events'
import mongoose from 'mongoose'
import { createApp } from '../server/app.js'
import { connectDb, disconnectDb } from '../server/db.js'
import { User, Article } from '../server/models.js'

let server, base
const userData = { name: 'Тестовый Автор', email: 'author@example.org', role: 'Редактор', bio: 'Профиль для проверки' }
const articleData = authorId => ({ title: 'Новая статья о Луне', content: 'Достаточно длинный текст новой статьи для проверки API.', authorId, topic: 'Луна', summary: 'Тестовая аннотация', image: 'moon' })
async function request(path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body) })
  const data = response.status === 204 ? null : await response.json()
  return { status: response.status, data, location: response.headers.get('location') }
}

before(async () => {
  await connectDb({ test: true })
  const { host, port, name, db } = mongoose.connection
  assert.equal(host, '127.0.0.1')
  assert.equal(name, 'hw70_test')
  const { version } = await db.admin().serverInfo()
  console.info(`Зенит · № 70 · MongoDB ${version} · ${host}:${port}/${name}`)
  server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = `http://127.0.0.1:${server.address().port}`
})
beforeEach(async () => {
  await Article.deleteMany({})
  await User.deleteMany({})
})
after(async () => {
  try {
    if (server)
      await new Promise(resolve => server.close(resolve))
  } finally {
    await disconnectDb()
  }
})

test('health, индексы и пустые коллекции', async () => {
  const health = await request('/api/health')
  assert.equal(health.status, 200)
  assert.equal(health.data.database, 'connected')
  assert.ok(health.data.memory.rssMiB > 0)
  assert.ok(health.data.memory.heapUsedMiB > 0)
  const [users, articles, stats] = await Promise.all([request('/api/users'), request('/api/articles'), request('/api/stats')])
  assert.deepEqual(users.data.items, [])
  assert.equal(articles.data.total, 0)
  assert.deepEqual(stats.data, { articles: 0, authors: 0, topics: [] })
  const [userIndexes, articleIndexes] = await Promise.all([User.listIndexes(), Article.listIndexes()])
  assert.ok(userIndexes.some(index => index.name === 'unique_email' && index.unique))
  assert.ok(articleIndexes.some(index => index.name === 'articles_by_author'))
  assert.ok(articleIndexes.some(index => index.name === 'articles_by_topic'))
})

test('полный CRUD автора, нормализация email и PUT', async () => {
  const created = await request('/api/users', 'POST', { ...userData, name: '  Тестовый Автор  ', email: ' AUTHOR@EXAMPLE.ORG ' })
  assert.equal(created.status, 201)
  assert.equal(created.data.name, userData.name)
  assert.equal(created.data.email, userData.email)
  assert.equal(created.location, `/api/users/${created.data._id}`)
  const path = created.location
  assert.equal((await request(path)).data.name, userData.name)
  const patched = await request(path, 'PATCH', { bio: 'Изменённый профиль' })
  assert.equal(patched.status, 200)
  assert.equal(patched.data.bio, 'Изменённый профиль')
  assert.equal(patched.data.email, userData.email)
  const replaced = await request(path, 'PUT', { name: 'Другой Автор', email: 'other@example.org' })
  assert.equal(replaced.status, 200)
  assert.equal(replaced.data.bio, '')
  assert.equal(replaced.data.role, 'Автор')
  assert.equal((await request(path, 'DELETE')).status, 204)
  assert.equal((await request(path)).status, 404)
})

test('CRUD статьи, populate, проекция списка и middleware при правке', async () => {
  const author = (await request('/api/users', 'POST', userData)).data
  const created = await request('/api/articles', 'POST', articleData(author._id))
  assert.equal(created.status, 201)
  assert.equal(created.data.author.name, userData.name)
  assert.equal(created.data.authorId, author._id)
  assert.equal(created.data.readingMinutes, 1)
  const path = created.location
  assert.equal((await request(path)).data.content, articleData(author._id).content)
  const listed = (await request('/api/articles')).data.items[0]
  assert.ok(!('content' in listed))
  assert.equal(listed.authorId, author._id)
  assert.equal(listed.author.name, userData.name)
  assert.equal((await request('/api/users')).data.items[0].articleCount, 1)
  const patched = await request(path, 'PATCH', { content: Array(361).fill('слово').join(' ') })
  assert.equal(patched.status, 200)
  assert.equal(patched.data.readingMinutes, 3)
  const changedImage = await request(path, 'PATCH', { image: 'rings' })
  assert.equal(changedImage.status, 200)
  assert.equal(changedImage.data.source, 'https://science.nasa.gov/resource/bright-slice/')
  assert.equal(changedImage.data.credit, 'NASA / JPL / Space Science Institute')
  const replaced = await request(path, 'PUT', { title: 'Полная замена статьи', content: 'Текст после полной замены документа статьи.', authorId: author._id })
  assert.equal(replaced.status, 200)
  assert.equal(replaced.data.summary, '')
  assert.equal(replaced.data.topic, 'Общее')
  assert.equal(replaced.data.readingMinutes, 1)
  assert.equal(replaced.data.credit, '')
  assert.equal((await request(path, 'DELETE')).status, 204)
  assert.equal((await request(path)).status, 404)
})

test('валидация схемы и запрет дубликатов email', async () => {
  const empty = await request('/api/users', 'POST', { name: 'А', email: 'bad' })
  assert.equal(empty.status, 422)
  assert.ok(empty.data.fields.name && empty.data.fields.email)
  const author = (await request('/api/users', 'POST', userData)).data
  assert.equal((await request('/api/users', 'POST', { ...userData, email: 'AUTHOR@EXAMPLE.ORG' })).status, 409)
  assert.equal((await request(`/api/users/${author._id}`, 'PUT', { name: 'Без email' })).status, 422)
  assert.equal((await request(`/api/users/${author._id}`)).data.email, userData.email)
  const invalid = await request('/api/articles', 'POST', { ...articleData(author._id), title: 'А', content: 'Мало', topic: '' })
  assert.equal(invalid.status, 422)
  assert.ok(invalid.data.fields.title && invalid.data.fields.content && invalid.data.fields.topic)
  assert.equal((await request('/api/articles', 'POST', articleData('000000000000000000000099'))).status, 422)
  assert.equal((await request('/api/articles', 'POST', articleData('wrong'))).status, 400)
  assert.equal(await Article.countDocuments(), 0)
})

test('невалидные поля, JSON, операторы и параметры отвергаются', async () => {
  assert.equal((await request('/api/users', 'POST')).status, 400)
  assert.equal((await request('/api/users', 'POST', [])).status, 400)
  assert.equal((await request('/api/users', 'POST', {})).status, 400)
  assert.equal((await request('/api/users', 'POST', { ...userData, email: { $ne: null } })).status, 400)
  assert.equal((await request('/api/users', 'POST', { ...userData, admin: true })).status, 400)
  assert.equal((await request('/api/users', 'POST', { ...userData, 'profile.admin': 'yes' })).status, 400)
  const malformed = await fetch(base + '/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' })
  assert.equal(malformed.status, 400)
  assert.equal((await request('/api/users/not-an-id')).status, 400)
  assert.equal((await request('/api/users/000000000000000000000099')).status, 404)
  const invalidPaths = ['/api/articles?limit=1000', '/api/articles?page=0', '/api/articles?page=1.5', '/api/articles?author=bad',
    '/api/articles?q=a&q=b', '/api/articles?author[$ne]=x', '/api/articles?unknown=x', '/api/stats?unexpected=x']
  const invalidResponses = await Promise.all(invalidPaths.map(path => request(path)))
  assert.ok(invalidResponses.every(response => response.status === 400))
  assert.equal((await request('/api/missing')).status, 404)
})

test('фильтры, ограничение выдачи, агрегация и экранирование поиска', async () => {
  const [one, two] = await User.create([userData, { ...userData, name: 'Второй Автор', email: 'second@example.org' }])
  await Article.create([{ ...articleData(one._id), title: 'Снимок Луны' }, { ...articleData(one._id), title: 'Кольца Сатурна', topic: 'Сатурн' },
    { ...articleData(two._id), title: 'Марсианские дюны', topic: 'Марс' }])
  const page = await request('/api/articles?page=2&limit=2')
  assert.equal(page.data.total, 3)
  assert.equal(page.data.pages, 2)
  assert.equal(page.data.items.length, 1)
  assert.equal((await request('/api/articles?topic=' + encodeURIComponent('Марс'))).data.total, 1)
  assert.equal((await request('/api/articles?author=' + one._id)).data.total, 2)
  assert.equal((await request('/api/articles?q=' + encodeURIComponent('ДЮНЫ'))).data.total, 1)
  assert.equal((await request('/api/articles?q=' + encodeURIComponent('.*'))).data.total, 0)
  assert.equal((await request('/api/users?q=' + encodeURIComponent('Второй'))).data.total, 1)
  assert.deepEqual((await request('/api/stats')).data, { articles: 3, authors: 2,
    topics: [{ count: 1, topic: 'Луна' }, { count: 1, topic: 'Марс' }, { count: 1, topic: 'Сатурн' }] })
})

test('автор с публикациями защищён от удаления, связь можно переназначить', async () => {
  const [one, two] = await User.create([userData, { ...userData, email: 'second@example.org' }])
  const article = (await request('/api/articles', 'POST', articleData(one._id))).data
  assert.equal((await request(`/api/users/${one._id}`, 'DELETE')).status, 409)
  const changed = await request(`/api/articles/${article._id}`, 'PATCH', { authorId: String(two._id) })
  assert.equal(changed.status, 200)
  assert.equal(changed.data.authorId, String(two._id))
  assert.equal((await request(`/api/users/${one._id}`, 'DELETE')).status, 204)
  assert.equal((await request(`/api/users/${two._id}`, 'DELETE')).status, 409)
})

test('одновременное создание статьи и удаление автора не оставляют оборванную связь', async () => {
  const author = await User.create(userData)
  const [created, removed] = await Promise.all([
    request('/api/articles', 'POST', articleData(String(author._id))),
    request(`/api/users/${author._id}`, 'DELETE')
  ])
  assert.ok(created.status === 201 && removed.status === 409 || created.status === 422 && removed.status === 204)
  const rows = await Article.find().lean()
  const ids = rows.map(row => row.authorId)
  assert.equal(await User.countDocuments({ _id: { $in: ids } }), new Set(ids.map(String)).size)
})
