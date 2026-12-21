import { users, articles } from '../shared/seed.js'

const storageKey = 'zenith-homework-70-v1'
const failure = (message, status = 422, fields) => Object.assign(new Error(message), { status, fields })
const initial = () => structuredClone({ users, articles })
let memory

export async function demoRequest(path, { method = 'GET', body } = {}) {
  try {
    const saved = localStorage.getItem(storageKey)
    memory = saved ? JSON.parse(saved) : memory ?? initial()
    if (!Array.isArray(memory.users) || !Array.isArray(memory.articles))
      throw new Error('invalid')
  } catch {
    throw failure('Не удалось прочитать данные демоверсии. Разрешите хранение данных сайта или очистите их в настройках браузера.', 503)
  }
  const url = new URL(path, 'https://demo.local')
  const [resource, id] = url.pathname.slice(1).split('/')
  const populated = row => ({ ...row, author: memory.users.find(user => user._id === row.authorId) ?? null,
    readingMinutes: Math.max(1, Math.ceil(row.content.trim().split(/\s+/u).length / 180)) })
  if (resource === 'health')
    return { status: 'ok', database: 'demo' }
  if (resource === 'stats') {
    const counts = new Map()
    for (const article of memory.articles)
      counts.set(article.topic, (counts.get(article.topic) ?? 0) + 1)
    return { articles: memory.articles.length, authors: memory.users.length,
      topics: [...counts].map(([topic, count]) => ({ topic, count })).sort((a, b) => a.topic.localeCompare(b.topic, 'ru')) }
  }
  if (!['articles', 'users'].includes(resource))
    throw failure('Страница не найдена.', 404)
  const rows = memory[resource]
  const current = rows.find(row => row._id === id)
  if (id && !current)
    throw failure('Запись не найдена.', 404)
  if (method === 'GET' && id)
    return resource === 'articles' ? populated(current) : { ...current, articleCount: memory.articles.filter(row => row.authorId === id).length }
  if (method === 'GET') {
    const query = url.searchParams
    const q = (query.get('q') || '').toLocaleLowerCase('ru')
    const limit = Math.min(50, Math.max(1, Number(query.get('limit')) || 12))
    const page = Math.max(1, Number(query.get('page')) || 1)
    if (resource === 'users') {
      const filtered = rows.filter(user => !q || [user.name, user.email].join(' ').toLocaleLowerCase('ru').includes(q))
        .toSorted((a, b) => a.name.localeCompare(b.name, 'ru'))
      return { items: filtered.slice((page - 1) * limit, page * limit).map(user => ({ ...user,
        articleCount: memory.articles.filter(row => row.authorId === user._id).length })), total: filtered.length,
        page, limit, pages: Math.max(1, Math.ceil(filtered.length / limit)) }
    }
    const filtered = rows.filter(row => (!q || [row.title, row.summary, row.content].join(' ').toLocaleLowerCase('ru').includes(q)) &&
      (!query.get('topic') || row.topic === query.get('topic')) && (!query.get('author') || row.authorId === query.get('author')))
      .toSorted((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || '') || a._id.localeCompare(b._id))
    return { items: filtered.slice((page - 1) * limit, page * limit).map(populated), total: filtered.length,
      page, limit, pages: Math.max(1, Math.ceil(filtered.length / limit)) }
  }
  if (method === 'DELETE') {
    if (resource === 'users' && memory.articles.some(row => row.authorId === id))
      throw failure('У автора есть статьи. Сначала переназначьте или удалите их.', 409)
    memory[resource] = rows.filter(row => row._id !== id)
  } else {
    const fields = {}
    const data = { ...(method === 'PATCH' ? current : {}), ...body }
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === 'string') data[key] = value.trim()
    }
    const rules = resource === 'users' ? { name: [2, 80], email: [3, 254], role: [0, 100], bio: [0, 500] } :
      { title: [3, 120], content: [20, 10000], summary: [0, 300], topic: [1, 50] }
    for (const [key, [min, max]] of Object.entries(rules)) {
      const value = data[key] ?? ''
      if (typeof value !== 'string' || value.length < min || value.length > max)
        fields[key] = `Допустимая длина: ${min}–${max} символов.`
      data[key] = value
    }
    if (resource === 'users') {
      data.email = data.email.toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(data.email))
        fields.email = 'Введите корректный email.'
      if (memory.users.some(user => user._id !== id && user.email === data.email))
        throw failure('Этот email уже используется.', 409, { email: 'Этот email уже используется.' })
    } else {
      if (!memory.users.some(user => user._id === data.authorId))
        fields.authorId = 'Выберите существующего автора.'
      if (!['', 'moon', 'rings', 'dunes'].includes(data.image ?? ''))
        fields.image = 'Выберите фотографию из списка.'
      const photo = articles.find(article => article.image === data.image)
      for (const key of ['alt', 'credit', 'source'])
        data[key] = photo?.[key] || ''
    }
    if (Object.keys(fields).length)
      throw failure('Проверьте поля формы.', 422, fields)
    const now = new Date().toISOString()
    const result = { ...data, _id: id || crypto.randomUUID().replaceAll('-', '').slice(0, 24),
      createdAt: current?.createdAt || now, updatedAt: now }
    if (current) rows[rows.indexOf(current)] = result
    else rows.unshift(result)
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(memory))
  } catch {
    memory = null
    throw failure('Не удалось сохранить изменения. Проверьте доступ к хранилищу браузера.', 503)
  }
  if (method === 'DELETE')
    return null
  const result = id ? memory[resource].find(row => row._id === id) : memory[resource][0]
  return resource === 'articles' ? populated(result) : result
}
