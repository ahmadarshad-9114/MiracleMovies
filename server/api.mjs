import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { catalog } from './catalog.mjs'

function template(value, tv = false) {
  if (!value) return
  const imdb = !tv && value.includes('{imdbId}')
  const slots = tv ? ['{tmdbId}', '{season}', '{episode}'] : [imdb ? '{imdbId}' : '{tmdbId}']
  if (
    !slots.every((s) => value.includes(s)) ||
    /[{}]/.test(slots.reduce((v, k) => v.replaceAll(k, '1'), value))
  )
    throw new Error('Check the player URL placeholders in .env.')
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || /[{}]/.test(url.host))
    throw new Error('The player needs a fixed HTTPS origin.')
  return { origin: url.origin, format: value, imdb }
}

export function createApi(env = {}, { dev = false, request } = {}) {
  const app = express()
  const origin = env.PUBLIC_ORIGIN ? new URL(env.PUBLIC_ORIGIN).origin : null
  const secure = origin?.startsWith('https://') ?? false
  const players = { movie: template(env.MOVIE_EMBED_URL), tv: template(env.TV_EMBED_URL, true) }
  // Offer the additional server only on media types configured for VidSrc.
  const secondary = ['movie', 'tv'].filter((type) => players[type]?.origin === 'https://vidsrc.sh')
  const allowed = [
    ...new Set([
      'https://www.youtube-nocookie.com',
      ...(secondary.length ? ['https://embed.vidrift.net'] : []),
      ...Object.values(players)
        .filter(Boolean)
        .map((p) => p.origin),
    ]),
  ]
  const sponsor =
    env.SPONSOR_NAME &&
    /^https:\/\//.test(env.SPONSOR_URL) &&
    /^\/[a-z0-9_-]+\.(webp|png|jpg)$/i.test(env.SPONSOR_IMAGE)
      ? { name: env.SPONSOR_NAME, url: new URL(env.SPONSOR_URL).href, image: env.SPONSOR_IMAGE }
      : null
  app.disable('x-powered-by')
  if (env.TRUST_LOOPBACK_PROXY === 'true') app.set('trust proxy', 'loopback')
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'none'"],
          objectSrc: ["'none'"],
          scriptSrc: dev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          fontSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https://image.tmdb.org'],
          frameSrc: allowed,
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
          connectSrc: dev ? ["'self'", 'ws://localhost:*', 'ws://127.0.0.1:*'] : ["'self'"],
          upgradeInsecureRequests: secure ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity: secure ? undefined : false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  )
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
    next()
  })
  app.use(
    '/api',
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      const host = req.get('host')
      if (!origin && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host || ''))
        return res.sendStatus(403)
      if (
        !['GET', 'HEAD'].includes(req.method) &&
        (!req.is('application/json') ||
          req.get('origin') !== (origin || 'http://' + host) ||
          (req.get('sec-fetch-site') && req.get('sec-fetch-site') !== 'same-origin'))
      ) {
        return res.status(403).json({ error: 'Request origin or content type rejected.' })
      }
      next()
    },
    rateLimit({
      windowMs: 60000,
      limit: 180,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Please slow down and try again in a minute.' },
    }),
    express.json({ limit: '8kb' }),
  )
  app.get('/api/config', (_req, res) =>
    res.json({
      live: Boolean(env.TMDB_TOKEN),
      movie: !!players.movie,
      tv: !!players.tv,
      sponsor,
      vidrift: secondary.length ? secondary : undefined,
    }),
  )
  const movieImdbId = catalog(app, env.TMDB_TOKEN, request)
  app.get('/api/player/:type/:id', async (req, res) => {
    const { type, id } = req.params,
      { season = '1', episode = '1' } = req.query
    if (
      !['movie', 'tv'].includes(type) ||
      ![id, season, episode].every((n) => typeof n === 'string' && /^[1-9]\d{0,8}$/.test(n))
    )
      return res.sendStatus(400)
    const p = players[type]
    if (!p) return res.status(404).json({ error: 'Full playback is unavailable.' })
    let imdbId = ''
    if (p.imdb) {
      try {
        imdbId = await movieImdbId(id)
      } catch {
        return res.status(503).json({ error: 'Could not look up this movie. Please try again shortly.' })
      }
      if (typeof imdbId !== 'string' || !/^tt\d{7,10}$/.test(imdbId)) {
        return res.status(404).json({ error: 'No player is available for this movie.' })
      }
    }
    const url = p.format
      .replaceAll('{tmdbId}', id)
      .replaceAll('{imdbId}', imdbId)
      .replaceAll('{season}', season)
      .replaceAll('{episode}', episode)
    if (new URL(url).origin !== p.origin) return res.sendStatus(400)
    res.json({ url })
  })
  return { app, secure }
}
