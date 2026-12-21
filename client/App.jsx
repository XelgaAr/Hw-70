import { useEffect, useRef, useState } from 'react'
import { isDemo, request } from './api.js'

const routeFromHash = () => window.location.hash.slice(2).split('/').filter(Boolean)
const dateLabel = value => value ? new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value)) : ''
const imageUrl = name => `${import.meta.env.BASE_URL}assets/media/${name}.webp`
const initials = name => name.split(/\s+/u).slice(0, 2).map(word => [...word][0]).join('')

function ArticleCard({ article }) {
  return <article className="article-card">
    <a className="cover" href={`#/articles/${article._id}`} tabIndex="-1" aria-hidden="true">
      {article.image ? <img src={imageUrl(article.image)} alt="" loading="lazy" /> : <span className="cover-placeholder">З / заметки о космосе</span>}
    </a>
    <div className="meta"><span>{article.topic}</span><span>{article.readingMinutes || 1} мин чтения</span></div>
    <h2><a href={`#/articles/${article._id}`}>{article.title}</a></h2>
    <p>{article.summary || article.content?.slice(0, 150)}</p>
    {article.author && <a className="byline" href={`#/authors/${article.author._id}`}>{article.author.name}<span aria-hidden="true"> ↗</span></a>}
  </article>
}

function Editor({ editor, users, close, saved }) {
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const user = editor.kind === 'users'
  const row = editor.row || {}
  const [authorQuery, setAuthorQuery] = useState('')
  const [authorBusy, setAuthorBusy] = useState(false)
  const [authorId, setAuthorId] = useState(row.authorId || row.author?._id || '')
  const [authorOptions, setAuthorOptions] = useState(row.author && !users.some(author => author._id === row.author._id) ? [...users, row.author] : users)
  const field = (name, label, options = {}) => <label className={options.wide ? 'wide' : ''} key={name}>
    <span>{label}{options.required && ' *'}</span>
    {options.multiline ? <textarea name={name} defaultValue={row[name] || ''} rows={options.rows || 3} maxLength={options.maxLength}
      required={options.required} minLength={options.minLength} aria-invalid={!!error?.fields?.[name]} aria-describedby={error?.fields?.[name] ? `error-${name}` : undefined} /> :
      <input name={name} type={options.type || 'text'} defaultValue={row[name] || ''} required={options.required} maxLength={options.maxLength}
        minLength={options.minLength} aria-invalid={!!error?.fields?.[name]} aria-describedby={error?.fields?.[name] ? `error-${name}` : undefined} />}
    {error?.fields?.[name] && <small className="field-error" id={`error-${name}`}>{error.fields[name]}</small>}
  </label>
  useEffect(() => { dialog.current.showModal() }, [])
  async function findAuthors() {
    setAuthorBusy(true)
    try {
      const result = await request(`/users?limit=50&q=${encodeURIComponent(authorQuery.trim())}`)
      const selected = authorOptions.find(author => author._id === authorId)
      setAuthorOptions(selected && !result.items.some(author => author._id === authorId) ? [selected, ...result.items] : result.items)
    } catch (error) {
      setError(error)
    } finally {
      setAuthorBusy(false)
    }
  }
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget))
      const result = await request(`/${editor.kind}${row._id ? '/' + row._id : ''}`, { method: row._id ? 'PATCH' : 'POST', body: data })
      saved(result)
    } catch (error) {
      setError(error)
    } finally {
      setBusy(false)
    }
  }
  return <dialog ref={dialog} className="editor" onCancel={event => { event.preventDefault(); if (!busy) close() }} aria-labelledby="editor-title">
    <div className="modal-head"><div><span className="eyebrow">{user ? 'Авторы журнала' : 'Рабочий стол редакции'}</span>
      <h2 id="editor-title">{row._id ? 'Редактировать' : 'Добавить'} {user ? 'автора' : 'статью'}</h2></div>
      <button className="icon-button" onClick={close} disabled={busy} aria-label="Закрыть редактор">×</button></div>
    <form onSubmit={submit}>
      <p className="form-note">Поля со звёздочкой обязательны.</p>
      {error && <div className="alert" role="alert">{error.message}</div>}
      <div className="form-grid">
        {user ? <>
          {field('name', 'Имя и фамилия', { required: true, minLength: 2, maxLength: 80 })}
          {field('email', 'Email', { required: true, type: 'email', maxLength: 254 })}
          {field('role', 'Роль в редакции', { wide: true, maxLength: 100 })}
          {field('bio', 'Об авторе', { wide: true, multiline: true, rows: 5, maxLength: 500 })}
        </> : <>
          {field('title', 'Название', { wide: true, required: true, minLength: 3, maxLength: 120 })}
          <div className="author-picker"><label><span>Автор *</span><select name="authorId" value={authorId} onChange={event => setAuthorId(event.target.value)} required aria-invalid={!!error?.fields?.authorId}>
            <option value="" disabled>Выберите автора</option>{authorOptions.map(author => <option key={author._id} value={author._id}>{author.name}</option>)}
          </select>{error?.fields?.authorId && <small className="field-error">{error.fields.authorId}</small>}</label>
            {users.length >= 50 && <div className="author-search"><label className="sr-only" htmlFor="author-search">Найти автора по имени или email</label>
              <input id="author-search" value={authorQuery} onChange={event => setAuthorQuery(event.target.value)} placeholder="Имя или email" maxLength="100"
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); findAuthors() } }} />
              <button className="text-button" type="button" onClick={findAuthors} disabled={authorBusy}>{authorBusy ? 'Поиск…' : 'Найти'}</button></div>}
          </div>
          {field('topic', 'Тема', { required: true, maxLength: 50 })}
          {field('summary', 'Краткое описание', { wide: true, multiline: true, maxLength: 300 })}
          {field('content', 'Текст статьи', { wide: true, required: true, multiline: true, rows: 9, minLength: 20, maxLength: 10000 })}
          <label className="wide"><span>Фотография</span><select name="image" defaultValue={row.image || ''}>
            <option value="">Без фотографии</option><option value="moon">Луна</option><option value="rings">Кольца Сатурна</option><option value="dunes">Марсианские дюны</option>
          </select></label>
        </>}
      </div>
      <div className="modal-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>Отмена</button>
        <button className="button" disabled={busy}>{busy ? 'Сохранение…' : 'Сохранить'}</button></div>
    </form>
  </dialog>
}

function DeleteDialog({ item, close, removed }) {
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { dialog.current.showModal() }, [])
  async function remove() {
    setBusy(true)
    setError('')
    try {
      await request(`/${item.kind}/${item.row._id}`, { method: 'DELETE' })
      removed()
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }
  return <dialog ref={dialog} className="confirmation" onCancel={event => { event.preventDefault(); if (!busy) close() }} aria-labelledby="delete-title">
    <h2 id="delete-title">Удалить {item.kind === 'users' ? 'автора' : 'статью'}?</h2>
    <p>«{item.row.title || item.row.name}». Запись будет удалена из {isDemo ? 'демоверсии в этом браузере' : 'базы данных'}.</p>
    {error && <div className="alert" role="alert">{error}</div>}
    <div className="modal-actions"><button className="button secondary" onClick={close} disabled={busy} autoFocus>Отмена</button>
      <button className="button danger" onClick={remove} disabled={busy}>{busy ? 'Удаление…' : 'Удалить'}</button></div>
  </dialog>
}

export default function App() {
  const [route, setRoute] = useState(routeFromHash)
  const [filters, setFilters] = useState({ q: '', topic: '', author: '', page: 1 })
  const [search, setSearch] = useState('')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [connected, setConnected] = useState(null)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [editor, setEditor] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [notice, setNotice] = useState('')
  const [section = 'articles', id] = route
  const authorsPage = section === 'authors'
  const knownRoute = ['articles', 'authors'].includes(section) && route.length < 3

  useEffect(() => {
    const navigate = () => { setLoading(true); setRoute(routeFromHash()); setFilters(current => ({ ...current, page: 1 })); window.scrollTo({ top: 0 }) }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setError('')
    const query = new URLSearchParams({ ...filters, limit: '6' })
    const detail = !knownRoute ? Promise.reject(new Error('Страница не найдена.')) :
      authorsPage ? request(id ? `/users/${id}` : `/users?limit=12&page=${filters.page}`, { signal: controller.signal }) :
        request(id ? `/articles/${id}` : `/articles?${query}`, { signal: controller.signal })
    const health = request('/health', { signal: controller.signal })
      .then(result => { if (active) setConnected(true); return result })
      .catch(error => { if (active) setConnected(false); throw error })
    Promise.all([health, request('/users?limit=50', { signal: controller.signal }),
      request('/stats', { signal: controller.signal }), detail,
      authorsPage && id ? request(`/articles?author=${id}&limit=6&page=${filters.page}`, { signal: controller.signal }) : Promise.resolve(null)])
      .then(([health, authors, stats, result, authorArticles]) => { if (active) setData({ health, authors: authors.items, stats, result, authorArticles }) })
      .catch(error => { if (active && error.name !== 'AbortError') setError(error.message === 'Failed to fetch' ? 'Нет связи с сервером. Проверьте, что приложение и MongoDB запущены.' : error.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false; controller.abort() }
  }, [section, id, knownRoute, filters.q, filters.topic, filters.author, filters.page, refresh])

  const changeFilter = patch => setFilters(current => ({ ...current, ...patch, page: 1 }))
  const newArticle = () => data?.authors.length ? setEditor({ kind: 'articles' }) : setNotice('Сначала добавьте автора во вкладке «Авторы».')
  const edit = (kind, row) => setEditor({ kind, row })
  const pagination = collection => collection && collection.pages > 1 && <nav className="pagination" aria-label="Страницы публикаций">
    <button className="button secondary" disabled={collection.page <= 1 || loading} onClick={() => setFilters(current => ({ ...current, page: current.page - 1 }))}>← Назад</button>
    <span>Страница {collection.page} из {collection.pages}</span>
    <button className="button secondary" disabled={collection.page >= collection.pages || loading} onClick={() => setFilters(current => ({ ...current, page: current.page + 1 }))}>Далее →</button>
  </nav>
  const tools = (kind, row) => <div className="record-tools"><button className="text-button" onClick={() => edit(kind, row)}>Редактировать</button>
    <button className="text-button delete-link" onClick={() => setDeleting({ kind, row })}>Удалить</button></div>

  return <div className="shell">
    <a className="skip-link" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main').focus() }}>К содержимому</a>
    <header className="masthead wrap"><a className="brand" href="#/articles"><span className="brand-mark" aria-hidden="true" />зенит<span className="brand-period">.</span></a>
      <span className="mast-note">Журнал о космосе<br />Рабочий стол редакции</span>
      <nav className="main-nav" aria-label="Основная навигация"><a href="#/articles" aria-current={!authorsPage ? 'page' : undefined} onClick={() => setFilters(current => ({ ...current, page: 1 }))}>Статьи</a>
        <a href="#/authors" aria-current={authorsPage ? 'page' : undefined} onClick={() => setFilters(current => ({ ...current, page: 1 }))}>Авторы</a></nav>
    </header>
    <div className="connection wrap"><span>Практическая работа № 70</span><span className={connected === false ? 'connection-status failed' : 'connection-status'}>
      <span className="status-dot" aria-hidden="true" />{isDemo ? 'Демоверсия · данные в этом браузере' : connected === false ? 'Нет соединения с базой' : connected === null ? 'Подключение…' : 'Данные MongoDB'}</span></div>
    <main className="wrap main-content" id="main" tabIndex="-1">
      {notice && <div className="notice" role="status">{notice}<button className="icon-button" onClick={() => setNotice('')} aria-label="Скрыть сообщение">×</button></div>}
      {error ? <section className="empty-state"><span className="eyebrow">Не удалось загрузить</span><h1>{error}</h1><p>Проверьте адрес страницы или повторите загрузку.</p>
        <button className="button" onClick={() => setRefresh(value => value + 1)}>Повторить</button><a className="text-button" href="#/articles">К статьям</a></section> :
      loading ? <section className="loading-state" role="status" aria-live="polite"><span className="spinner" aria-hidden="true" /><p>Загружаем редакцию…</p></section> : data && <>
        {!id && <div className="page-heading"><div><span className="eyebrow">{authorsPage ? 'Люди за текстами' : 'Наблюдаем. Изучаем. Рассказываем.'}</span>
          <h1>{authorsPage ? 'Авторы журнала' : 'Публикации'}</h1><p>{authorsPage ? 'Знакомьтесь с редакцией и управляйте профилями.' : 'Космос в деталях — от лунных морей до марсианских дюн.'}</p></div>
          <button className="button" onClick={authorsPage ? () => edit('users') : newArticle}>+ {authorsPage ? 'Добавить автора' : 'Новая статья'}</button></div>}
        {!id && !authorsPage && <>
          <div className="catalog-summary"><span>Публикаций <strong>{data.stats.articles}</strong></span><span>Авторов <strong>{data.stats.authors}</strong></span><span>Тем <strong>{data.stats.topics.length}</strong></span></div>
          <form className="filters" role="search" onSubmit={event => { event.preventDefault(); changeFilter({ q: search.trim() }) }}>
            <div className="search"><label className="sr-only" htmlFor="search">Поиск по статьям</label><input id="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Найти статью…" maxLength="100" />
              <button type="submit" aria-label="Найти статьи">Найти <span aria-hidden="true">↗</span></button></div>
            <label><span className="sr-only">Тема</span><select value={filters.topic} onChange={event => changeFilter({ topic: event.target.value })}>
              <option value="">Все темы</option>{data.stats.topics.map(row => <option key={row.topic} value={row.topic}>{row.topic}</option>)}</select></label>
            <label><span className="sr-only">Автор</span><select value={filters.author} onChange={event => changeFilter({ author: event.target.value })}>
              <option value="">Все авторы</option>{data.authors.map(author => <option key={author._id} value={author._id}>{author.name}</option>)}</select></label>
          </form>
          {filters.q || filters.topic || filters.author ? <div className="results-line"><span>Найдено публикаций: {data.result.total}</span><button className="text-button" onClick={() => { setSearch(''); setFilters({ q: '', topic: '', author: '', page: 1 }) }}>Сбросить фильтры</button></div> : null}
          {data.result.items.length ? <div className="article-grid">{data.result.items.map(article => <ArticleCard key={article._id} article={article} />)}</div> :
            <div className="empty-state compact"><h2>{data.stats.articles ? 'По вашему запросу ничего не найдено' : 'Первая статья ещё впереди'}</h2><p>{data.stats.articles ? 'Попробуйте другую тему, автора или поисковую фразу.' : 'Добавьте публикацию с помощью кнопки «Новая статья».'}</p></div>}
          {pagination(data.result)}
        </>}
        {!id && authorsPage && <><div className="author-directory">{data.result.items.length ? data.result.items.map((author, index) => <article className="author-row" key={author._id}>
          <span className="author-number">{String((data.result.page - 1) * data.result.limit + index + 1).padStart(2, '0')}</span><a className="avatar" href={`#/authors/${author._id}`} tabIndex="-1" aria-hidden="true">{initials(author.name)}</a>
          <div className="author-copy"><h2><a href={`#/authors/${author._id}`}>{author.name}</a></h2><p>{author.role || 'Автор журнала'}</p><span>Публикаций: {author.articleCount ?? '—'}</span></div>
          <div className="author-links"><a href={`#/authors/${author._id}`}>Профиль <span aria-hidden="true">↗</span></a>{tools('users', author)}</div>
        </article>) : <div className="empty-state compact"><h2>Давайте познакомимся</h2><p>Добавьте первого автора, чтобы начать публиковать статьи.</p></div>}</div>{pagination(data.result)}</>}
        {id && !authorsPage && <article className="story">
          <a className="back-link" href="#/articles">← Все публикации</a>
          <div className="story-header"><div className="meta"><span>{data.result.topic}</span><span>{dateLabel(data.result.date || data.result.createdAt)}</span><span>{data.result.readingMinutes || 1} мин чтения</span></div>
            <h1>{data.result.title}</h1><p className="story-lead">{data.result.summary}</p>
            <div className="story-author">{data.result.author && <a className="byline" href={`#/authors/${data.result.author._id}`}><span className="avatar small">{initials(data.result.author.name)}</span>{data.result.author.name}</a>}{tools('articles', data.result)}</div>
          </div>
          {data.result.image && <figure className="story-figure"><img src={imageUrl(data.result.image)} alt={data.result.alt || data.result.title} />
            {data.result.credit && <figcaption>{data.result.credit}{data.result.source && <> · <a href={data.result.source} target="_blank" rel="noreferrer">Источник фотографии ↗</a></>}</figcaption>}</figure>}
          <div className="story-body">{data.result.content.split(/\n\s*\n/u).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
        </article>}
        {id && authorsPage && <section className="profile">
          <a className="back-link" href="#/authors">← Все авторы</a><div className="profile-heading"><span className="avatar large">{initials(data.result.name)}</span>
            <div><span className="eyebrow">{data.result.role || 'Автор журнала'}</span><h1>{data.result.name}</h1><a className="email" href={`mailto:${data.result.email}`}>{data.result.email}</a></div></div>
          <p className="profile-bio">{data.result.bio || 'Автор пока не добавил информацию о себе.'}</p>{tools('users', data.result)}
          <div className="section-heading"><h2>Публикации автора</h2><span>Материалов: {data.authorArticles.total}</span></div>
          {data.authorArticles.items.length ? <div className="article-grid">{data.authorArticles.items.map(article => <ArticleCard key={article._id} article={article} />)}</div> :
            <div className="empty-state compact"><p>У этого автора пока нет публикаций.</p></div>}{pagination(data.authorArticles)}
        </section>}
      </>}
    </main>
    <footer className="footer wrap"><span>Зенит / редакция</span><span>Тексты, люди и новые открытия</span><a href="#/articles">Вернуться к публикациям ↑</a></footer>
    {editor && <Editor editor={editor} users={data?.authors || []} close={() => setEditor(null)} saved={row => {
      const destination = editor.kind === 'users' ? 'authors' : 'articles'
      setEditor(null); setRefresh(value => value + 1); window.location.hash = `/${destination}/${row._id}`; setNotice('Изменения сохранены.')
    }} />}
    {deleting && <DeleteDialog item={deleting} close={() => setDeleting(null)} removed={() => {
      const destination = deleting.kind === 'users' ? 'authors' : 'articles'
      setDeleting(null); setRefresh(value => value + 1); setFilters(current => ({ ...current, page: 1 })); window.location.hash = `/${destination}`; setNotice('Запись удалена.')
    }} />}
  </div>
}
