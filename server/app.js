import express from 'express'
import mongoose from 'mongoose'
import { resolve } from 'node:path'
import { User, Article } from './models.js'

const fail = (status, message) => Object.assign(new Error(message), { status })
const isId = value => typeof value === 'string' && /^[\da-f]{24}$/i.test(value)
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const authorFields = 'name email role bio'
const userKeys = ['name', 'email', 'role', 'bio']
const articleKeys = ['title', 'summary', 'content', 'authorId', 'topic', 'image']
const articleView = row => ({ ...row, author: row.authorId, authorId: row.authorId?._id ?? null })

function query(req, keys) {
  if (Object.entries(req.query).some(([key, value]) => !keys.includes(key) || typeof value !== 'string' || value.length > 100))
    throw fail(400, 'Некорректные параметры запроса')
  const page = req.query.page ?? '1'
  const limit = req.query.limit ?? '12'
  if (!/^[1-9]\d{0,4}$/.test(page) || !/^[1-9]\d?$/.test(limit) || Number(limit) > 50)
    throw fail(400, 'Страница должна быть от 1 до 99999, лимит — от 1 до 50')
  return { page: Number(page), limit: Number(limit) }
}

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('query parser', 'simple')
  app.use(express.json({ limit: '64kb' }))
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.get('/api/health', (req, res) => {
    const connected = mongoose.connection.readyState === 1
    const memory = process.memoryUsage()
    res.status(connected ? 200 : 503).json({ status: connected ? 'ok' : 'unavailable', database: connected ? 'connected' : 'disconnected',
      memory: { rssMiB: Math.round(memory.rss / 104857.6) / 10, heapUsedMiB: Math.round(memory.heapUsed / 104857.6) / 10 } })
  })
  app.get('/api/stats', async (req, res) => {
    query(req, [])
    const [articles, authors, topics] = await Promise.all([
      Article.countDocuments(), User.countDocuments(),
      Article.aggregate([{ $group: { _id: '$topic', count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } },
        { $project: { _id: 0, topic: '$_id', count: 1 } }])
    ])
    res.json({ articles, authors, topics })
  })
  app.get('/api/users', async (req, res) => {
    const { page, limit } = query(req, ['q', 'page', 'limit'])
    const filter = req.query.q?.trim() ? { $or: ['name', 'email'].map(field => ({ [field]: { $regex: escape(req.query.q.trim()), $options: 'i' } })) } : {}
    const [items, total] = await Promise.all([
      User.find(filter).sort({ name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(), User.countDocuments(filter)
    ])
    const counts = await Article.aggregate([{ $match: { authorId: { $in: items.map(user => user._id) } } },
      { $group: { _id: '$authorId', count: { $sum: 1 } } }])
    const byId = new Map(counts.map(row => [String(row._id), row.count]))
    res.json({ items: items.map(user => ({ ...user, articleCount: byId.get(String(user._id)) ?? 0 })), total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) })
  })
  app.get('/api/articles', async (req, res) => {
    const { page, limit } = query(req, ['q', 'topic', 'author', 'page', 'limit'])
    if (req.query.author && !isId(req.query.author))
      throw fail(400, 'Некорректный идентификатор автора')
    const filter = {
      ...(req.query.topic ? { topic: req.query.topic } : {}),
      ...(req.query.author ? { authorId: req.query.author } : {}),
      ...(req.query.q?.trim() ? { $or: ['title', 'summary', 'content'].map(field => ({ [field]: { $regex: escape(req.query.q.trim()), $options: 'i' } })) } : {})
    }
    const [items, total] = await Promise.all([
      Article.find(filter).select('-content').sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate('authorId', authorFields).lean(),
      Article.countDocuments(filter)
    ])
    res.json({ items: items.map(articleView), total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) })
  })

  let pending = Promise.resolve()
  for (const [resource, Model, keys] of [['users', User, userKeys], ['articles', Article, articleKeys]]) {
    app.param(resource === 'users' ? 'userId' : 'articleId', (req, res, next, value) => {
      if (!isId(value))
        throw fail(400, 'Некорректный идентификатор')
      next()
    })
    const path = `/api/${resource}/:${resource === 'users' ? 'userId' : 'articleId'}`
    app.get(path, async (req, res) => {
      query(req, [])
      const request = Model.findById(req.params.userId ?? req.params.articleId)
      const row = await (Model === Article ? request.populate('authorId', authorFields) : request).lean()
      if (!row)
        throw fail(404, 'Запись не найдена')
      res.json(Model === Article ? articleView(row) : row)
    })
    const mutate = async (req, res) => {
      const previous = pending
      let release
      pending = new Promise(resolve => { release = resolve })
      await previous
      try {
        query(req, [])
        const isNew = req.method === 'POST'
        const current = isNew ? new Model() : await Model.findById(req.params.userId ?? req.params.articleId)
        if (!current)
          throw fail(404, 'Запись не найдена')
        if (req.method === 'DELETE') {
          if (Model === User && await Article.exists({ authorId: current._id }))
            throw fail(409, 'У автора есть статьи. Сначала удалите их или выберите другого автора.')
          await current.deleteOne()
          return res.status(204).end()
        }
        const body = req.body
        if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length ||
          Object.entries(body).some(([key, value]) => !keys.includes(key) || typeof value !== 'string'))
          throw fail(400, 'Передайте разрешённые текстовые поля в JSON')
        if ('authorId' in body && !isId(body.authorId))
          throw fail(400, 'Некорректный идентификатор автора')
        if (req.method === 'PUT') {
          const defaults = Model === User ? { name: undefined, email: undefined, role: 'Автор', bio: '' } :
            { title: undefined, content: undefined, authorId: undefined, summary: '', topic: 'Общее', image: '' }
          current.set(defaults)
        }
        current.set(body)
        await current.save()
        const row = Model === Article ? articleView((await current.populate('authorId', authorFields)).toObject()) : current.toObject()
        if (isNew)
          res.location(`/api/${resource}/${current._id}`)
        res.status(isNew ? 201 : 200).json(row)
      } finally {
        release()
      }
    }
    app.post(`/api/${resource}`, mutate)
    app.put(path, mutate)
    app.patch(path, mutate)
    app.delete(path, mutate)
  }
  app.use('/api', (req, res) => res.status(404).json({ error: 'Маршрут не найден' }))
  app.use(express.static(resolve(import.meta.dirname, '../dist')))
  app.use((req, res) => res.status(404).send('Страница не найдена'))
  app.use((error, req, res, next) => {
    if (res.headersSent)
      return next(error)
    if (error.name === 'ValidationError')
      return res.status(422).json({ error: 'Проверьте заполненные поля', fields: Object.fromEntries(Object.entries(error.errors).map(([key, value]) => [key, value.message])) })
    if (error.code === 11000)
      return res.status(409).json({ error: 'Автор с таким email уже существует', fields: { email: 'Email уже используется' } })
    const status = error.type === 'entity.parse.failed' ? 400 : error.type === 'entity.too.large' ? 413 : error.status ??
      (['MongoNetworkError', 'MongoServerSelectionError', 'MongooseServerSelectionError'].includes(error.name) ? 503 : 500)
    if (status >= 500)
      console.error(error.name)
    res.status(status).json({ error: status === 500 ? 'Ошибка сервера' : status === 503 ? 'Нет соединения с MongoDB' :
      error.type === 'entity.parse.failed' ? 'Некорректный JSON' : status === 413 ? 'Запрос слишком большой' : error.message })
  })
  return app
}
