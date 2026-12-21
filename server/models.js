import mongoose from 'mongoose'
import { articles } from '../shared/seed.js'

const { Schema, model } = mongoose
const photos = new Map(articles.map(({ image, alt, credit, source }) => [image, { alt, credit, source }]))
const options = { timestamps: true, versionKey: false, strict: 'throw', autoIndex: false, autoCreate: false, bufferCommands: false }
const userSchema = new Schema({
  name: { type: String, trim: true, required: [true, 'Укажите имя'], minLength: [2, 'Имя должно содержать от 2 символов'], maxLength: [80, 'Имя длиннее 80 символов'] },
  email: { type: String, trim: true, lowercase: true, required: [true, 'Укажите email'], maxLength: 254, match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Укажите корректный email'] },
  role: { type: String, trim: true, default: 'Автор', maxLength: [100, 'Роль длиннее 100 символов'] },
  bio: { type: String, trim: true, default: '', maxLength: [500, 'Описание длиннее 500 символов'] }
}, options)
userSchema.index({ email: 1 }, { unique: true, name: 'unique_email' })
userSchema.index({ name: 1, _id: 1 }, { name: 'authors_by_name' })
export const User = model('User', userSchema, 'users')

const articleSchema = new Schema({
  title: { type: String, trim: true, required: [true, 'Укажите заголовок'], minLength: [3, 'Заголовок должен содержать от 3 символов'], maxLength: [120, 'Заголовок длиннее 120 символов'] },
  summary: { type: String, trim: true, default: '', maxLength: [300, 'Аннотация длиннее 300 символов'] },
  content: { type: String, trim: true, required: [true, 'Введите текст статьи'], minLength: [20, 'Текст должен содержать от 20 символов'], maxLength: [10000, 'Текст длиннее 10000 символов'] },
  authorId: { type: Schema.Types.ObjectId, ref: 'User', required: [true, 'Выберите автора'], validate: {
    validator: async value => Boolean(await User.exists({ _id: value })), message: 'Такой автор не существует'
  } },
  topic: { type: String, trim: true, default: 'Общее', required: [true, 'Укажите тему'], maxLength: [50, 'Тема длиннее 50 символов'] },
  image: { type: String, enum: ['', 'moon', 'rings', 'dunes'], default: '' },
  alt: { type: String, default: '', maxLength: 200 },
  credit: { type: String, default: '', maxLength: 200 },
  source: { type: String, default: '', maxLength: 500 },
  date: { type: Date, default: Date.now },
  readingMinutes: { type: Number, default: 1, min: 1 }
}, options)
articleSchema.index({ authorId: 1, createdAt: -1, _id: -1 }, { name: 'articles_by_author' })
articleSchema.index({ topic: 1, createdAt: -1, _id: -1 }, { name: 'articles_by_topic' })
articleSchema.index({ createdAt: -1, _id: -1 }, { name: 'recent_articles' })
articleSchema.pre('validate', function () {
  this.readingMinutes = Math.max(1, Math.ceil((this.content?.trim().split(/\s+/u).length ?? 0) / 180))
  if (this.isModified('image')) {
    Object.assign(this, photos.get(this.image) ?? { alt: '', credit: '', source: '' })
  }
})
articleSchema.post('save', function (document) {
  if (!process.env.NODE_TEST_CONTEXT)
    console.info(`Сохранена статья ${document._id}`)
})
export const Article = model('Article', articleSchema, 'articles')
