import { demoRequest } from './demo.js'

export const isDemo = import.meta.env.VITE_DEMO === 'true'
const base = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')

export async function request(path, options = {}) {
  if (isDemo)
    return demoRequest(path, options)
  const response = await fetch(base + path, {
    ...options,
    headers: { ...options.headers, ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined
  })
  if (response.status === 204)
    return null
  const data = await response.json().catch(() => ({ error: 'Сервер вернул неожиданный ответ.' }))
  if (!response.ok)
    throw Object.assign(new Error(data.error || 'Не удалось выполнить запрос.'), { status: response.status, fields: data.fields })
  return data
}
