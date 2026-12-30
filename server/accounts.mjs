import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'

const derive = promisify(scrypt)
const fingerprint = (value) => createHash('sha256').update(value).digest('hex')
const lifetime = 30 * 86400 * 1000
const credentials = z
  .object({
    username: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_]{3,24}$/),
    password: z.string().min(12).max(128),
  })
  .strict()
const entry = z.object({
  type: z.enum(['movie', 'tv']),
  id: z.number().int().min(1).max(999999999),
  title: z.string().min(1).max(350),
  year: z.number().int().min(0).max(9999),
  poster: z
    .string()
    .regex(/^(?:\/art\/\d+-poster\.webp|https:\/\/image\.tmdb\.org\/t\/p\/w500\/[\w.-]+|)$/),
  genres: z.array(z.string().max(45)).max(20),
  rating: z.number().min(0).max(10),
  season: z.number().int().min(1).max(10000).optional(),
  episode: z.number().int().min(1).max(100000).optional(),
})
const edit = z
  .object({
    kind: z.enum(['list', 'history', 'liked']),
    action: z.enum(['save', 'remove', 'clear']),
    item: entry.optional(),
  })
  .refine((v) => (v.action === 'clear' ? v.kind === 'history' : !!v.item))

export function accounts(app, { path, secure }) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE NOT NULL, salt TEXT NOT NULL, hash BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS library (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, media TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY(user_id,kind,media)
    );
  `)
  const lookup = db.prepare(
    'SELECT id,username FROM users JOIN sessions ON id=user_id WHERE digest=? AND expires>?',
  )
  const cookie = secure ? '__Host-miracle' : 'miracle'
  const flags = { httpOnly: true, secure, sameSite: 'lax', path: '/' }
  const limiter = rateLimit({
    windowMs: 900000,
    limit: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many attempts. Try again in 15 minutes.' },
  })
  function identify(req) {
    const token = req.headers.cookie
      ?.split(/; */)
      .find((c) => c.startsWith(cookie + '='))
      ?.split('=')[1]
    return token ? fingerprint(token) : ''
  }
  function session(user) {
    const library = { list: [], history: [], liked: [] }
    if (user) {
      const rows = db
        .prepare('SELECT kind,item FROM library WHERE user_id=? ORDER BY rowid DESC')
        .all(user.id)
      for (const row of rows) library[row.kind].push(JSON.parse(row.item))
    }
    return { username: user?.username ?? null, library }
  }
  const current = (req) => lookup.get(identify(req), Date.now())
  app.get('/api/session', (req, res) => res.json(session(current(req))))
  let pending = 0
  app.post(['/api/login', '/api/register'], limiter, async (req, res) => {
    const parsed = credentials.safeParse(req.body)
    if (!parsed.success)
      return res
        .status(400)
        .json({ error: 'Use 3–24 letters, numbers or underscores and a 12–128 character password.' })
    if (pending >= 3)
      return res.status(503).json({ error: 'Sign-in is busy. Please try again shortly.' })
    const { username, password } = parsed.data
    const registering = req.path === '/api/register'
    const user = registering ? null : db.prepare('SELECT * FROM users WHERE username=?').get(username)
    const salt = user?.salt ?? randomBytes(16).toString('hex')
    let hash
    pending++
    try {
      hash = await derive(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 })
    } finally {
      pending--
    }
    let id = user?.id
    if (registering) {
      const result = db
        .prepare('INSERT OR IGNORE INTO users(username,salt,hash) VALUES(?,?,?)')
        .run(username, salt, hash)
      if (!result.changes) return res.status(409).json({ error: 'That username is unavailable.' })
      id = result.lastInsertRowid
    } else if (!user || !timingSafeEqual(user.hash, hash)) {
      return res.status(401).json({ error: 'Incorrect username or password.' })
    }
    const token = randomBytes(32).toString('hex')
    db.prepare('DELETE FROM sessions WHERE expires<=? OR digest=?').run(Date.now(), identify(req))
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(fingerprint(token), id, Date.now() + lifetime)
    res
      .cookie(cookie, token, { ...flags, maxAge: lifetime })
      .json(session({ id, username: user?.username ?? username }))
  })
  app.post('/api/logout', (req, res) => {
    db.prepare('DELETE FROM sessions WHERE digest=?').run(identify(req))
    res.clearCookie(cookie, flags).json({ ok: true })
  })
  app.post('/api/library', (req, res) => {
    const user = current(req)
    if (!user) return res.status(401).json({ error: 'Session expired. Please sign in again.' })
    const parsed = edit.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Invalid library entry.' })
    const { kind, item, action } = parsed.data
    if (action === 'clear')
      db.prepare('DELETE FROM library WHERE user_id=? AND kind=?').run(user.id, kind)
    else {
      const key = item.type + '-' + item.id
      if (action === 'save') {
        db.prepare('INSERT OR REPLACE INTO library VALUES (?,?,?,?)').run(
          user.id,
          kind,
          key,
          JSON.stringify(item),
        )
        db.prepare(
          'DELETE FROM library WHERE rowid IN (SELECT rowid FROM library WHERE user_id=? AND kind=? ORDER BY rowid DESC LIMIT -1 OFFSET ?)',
        ).run(user.id, kind, kind === 'history' ? 100 : 500)
      } else
        db.prepare('DELETE FROM library WHERE user_id=? AND kind=? AND media=?').run(user.id, kind, key)
    }
    res.json({ ok: true })
  })
  return db
}
