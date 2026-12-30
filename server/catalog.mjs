import { z } from 'zod'
import starter from '../src/catalog.json' with { type: 'json' }
import episodes from './episodes.json' with { type: 'json' }

const genres = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action',
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-Fi',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'War',
}
const art = (file, size) =>
  file && /^\/[\w.-]+$/.test(file) ? 'https://image.tmdb.org/t/p/' + size + file : ''

// Keep the daily leader first and reserve space for both formats when possible.
function dailyPicks(results) {
  const today = new Date().toISOString().slice(0, 10)
  const seen = new Set()
  const available = results.filter((t) => {
    const date = t.release_date || t.first_air_date
    const key = t.media_type + ':' + t.id
    if (
      !['movie', 'tv'].includes(t.media_type) ||
      t.adult ||
      !Number.isSafeInteger(t.id) ||
      t.id < 1 ||
      !date ||
      date > today ||
      !(t.title || t.name) ||
      !t.overview ||
      !art(t.poster_path, 'w500') ||
      !art(t.backdrop_path, 'w1280') ||
      seen.has(key)
    )
      return false
    seen.add(key)
    return true
  })
  const picks = new Set()
  for (const type of ['movie', 'tv']) {
    for (const t of available.filter((t) => t.media_type === type).slice(0, 2)) picks.add(t)
  }
  for (const t of available) {
    if (picks.size === 5) break
    picks.add(t)
  }
  return available.filter((t) => picks.has(t))
}

function card(t, type = t.media_type) {
  return {
    id: t.id,
    type,
    title: t.title || t.name,
    description: t.overview || '',
    year: parseInt(t.release_date || t.first_air_date) || 0,
    genres: [
      ...new Set(
        (t.genre_ids || t.genres?.map((g) => g.id) || [])
          .flatMap((g) =>
            g === 10759 ? ['Action', 'Adventure'] : g === 10765 ? ['Sci-Fi', 'Fantasy'] : [genres[g]],
          )
          .filter(Boolean),
      ),
    ],
    poster: art(t.poster_path, 'w500'),
    backdrop: art(t.backdrop_path, 'w1280'),
    rating: Math.round((t.vote_average || 0) * 10) / 10,
  }
}
function details(t, type) {
  const videos = (t.videos?.results || []).filter(
    (v) => v.site === 'YouTube' && v.type === 'Trailer' && /^[\w-]{11}$/.test(v.key),
  )
  const cert =
    type === 'movie'
      ? t.release_dates?.results
          .find((c) => c.iso_3166_1 === 'US')
          ?.release_dates.find((r) => r.certification)?.certification
      : t.content_ratings?.results.find((c) => c.iso_3166_1 === 'US')?.rating
  return {
    ...card(t, type),
    runtime: t.runtime || undefined,
    certificate: cert,
    director: t.credits?.crew.find((c) => c.job === 'Director')?.name,
    cast: t.credits?.cast.slice(0, 6).map((c) => c.name) || [],
    seasons: t.seasons
      ?.filter((s) => s.season_number > 0 && s.episode_count > 0)
      .map((s) => s.season_number),
    trailer: (videos.find((v) => v.official) || videos[0])?.key,
  }
}
const typeId = z.object({ type: z.enum(['movie', 'tv']), id: z.string().regex(/^[1-9]\d{0,8}$/) })
const seasonId = typeId.pick({ id: true }).extend({ season: z.string().regex(/^[1-9]\d{0,3}$/) })
const listing = z
  .object({
    page: z.coerce.number().int().min(1).max(500).default(1),
    feed: z
      .enum(['trending', 'movies', 'tv', 'search', 'top', 'recent', 'discover', 'anime'])
      .default('trending'),
    media: z.enum(['tv', 'movie']).optional(),
    genre: z.string().min(1).max(35).optional(),
    q: z.string().trim().min(1).max(100).optional(),
  })
  .refine((v) => v.feed !== 'search' || !!v.q)

export function catalog(app, token, request = fetch) {
  const cache = new Map()
  const pending = new Map()
  function titleRecord(type, id) {
    return tmdb(type + '/' + id, {
      append_to_response: 'credits,videos,' + (type === 'tv' ? 'content_ratings' : 'release_dates'),
    })
  }
  async function tmdb(path, params = {}, timeout = 6500) {
    if (!token) throw new Error('Catalog offline')
    const query = new URLSearchParams({ language: 'en-US', ...params })
    const key = path + '?' + query
    const hit = cache.get(key)
    if (hit?.expires > Date.now()) return hit.value
    if (pending.has(key)) return pending.get(key)
    const headers = { Accept: 'application/json' }
    if (/^[a-f\d]{32}$/i.test(token)) query.set('api_key', token)
    else headers.Authorization = 'Bearer ' + token
    const promise = request('https://api.themoviedb.org/3/' + path + '?' + query, {
      headers,
      signal: AbortSignal.timeout(timeout),
      redirect: 'error',
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load catalog')
        const value = await res.json()
        if (cache.size >= 160) cache.delete(cache.keys().next().value)
        cache.set(key, { value, expires: Date.now() + 900000 })
        return value
      })
      .finally(() => pending.delete(key))
    pending.set(key, promise)
    return promise
  }
  async function spotlight(t) {
    const item = { ...card(t), preview: art(t.backdrop_path, 'w300') }
    const type = t.media_type
    try {
      const record = await tmdb(
        type + '/' + t.id,
        {
          append_to_response: 'images,videos,' + (type === 'tv' ? 'content_ratings' : 'release_dates'),
          include_image_language: 'en,null',
        },
        2800,
      )
      if (record.adult || record.id !== t.id) return null
      const logo = record.images?.logos?.find(
        (image) =>
          image.iso_639_1 === 'en' &&
          image.aspect_ratio >= 1.5 &&
          image.width >= 400 &&
          /\.png$/i.test(image.file_path),
      )
      // Portrait artwork without lettering gives the title its own space on phones.
      const portrait = record.images?.posters?.find(
        (image) => image.iso_639_1 === null && image.width >= 600 && image.aspect_ratio < 0.8,
      )
      const { runtime, certificate, seasons, trailer } = details(record, type)
      return {
        ...item,
        runtime,
        certificate,
        seasons,
        trailer,
        logo: art(logo?.file_path, 'w500'),
        portrait: art(portrait?.file_path, 'w780'),
      }
    } catch {
      // Missing artwork or runtime must not take the whole carousel offline.
      return item
    }
  }
  app.get('/api/featured', async (_req, res) => {
    if (!token) return res.json({ items: [] })
    try {
      const { results } = await tmdb('trending/all/day', { page: 1, include_adult: false }, 3500)
      const items = (await Promise.all(dailyPicks(results).map(spotlight))).filter(Boolean)
      if (items.length) {
        res.set('Cache-Control', 'public, max-age=300')
        res.set('Netlify-CDN-Cache-Control', 'public, s-maxage=900, stale-while-revalidate=60')
      }
      res.json({ items })
    } catch {
      res.status(503).json({ error: 'Daily picks unavailable.' })
    }
  })
  app.get('/api/catalog', async (req, res) => {
    const parsed = listing.safeParse(req.query)
    if (!parsed.success) return res.status(400).json({ error: 'Invalid catalog query.' })
    const { feed, q, page, genre, media } = parsed.data
    const path = {
      movies: 'movie/popular',
      tv: 'tv/popular',
      trending: 'trending/all/week',
      search: 'search/multi',
      top: 'movie/top_rated',
      recent: 'movie/now_playing',
    }[feed]
    try {
      if (feed === 'discover' || feed === 'anime') {
        const anime = feed === 'anime'
        const today = new Date().toISOString().slice(0, 10)
        const formats = anime ? ['tv', 'movie'] : ['movie', 'tv']
        const groups = await Promise.all(
          (media ? [media] : formats).map(async (type) => {
            const ids = Object.keys(genres).filter(
              (id) => +id < 10000 || [10749, 10751, 10752, 10770].includes(+id),
            )
            const tvOnly = {
              Action: '10759',
              Adventure: '10759',
              'Sci-Fi': '10765',
              Fantasy: '10765',
              War: '10768',
            }
            const code =
              type === 'tv' && Object.hasOwn(tvOnly, genre)
                ? tvOnly[genre]
                : ids.find((id) => genres[id] === genre)
            if (genre && !code) return { items: [], pages: 0 }
            const params = {
              page,
              include_adult: false,
              sort_by: 'popularity.desc',
              ...(code ? { with_genres: code } : {}),
              ...(anime
                ? {
                    with_original_language: 'ja',
                    with_genres: code && code !== '16' ? '16,' + code : '16',
                    [type === 'tv' ? 'first_air_date.lte' : 'primary_release_date.lte']: today,
                  }
                : {}),
            }
            const r = await tmdb('discover/' + type, params)
            return {
              items: r.results
                .filter(
                  (t) =>
                    !t.adult &&
                    t.poster_path &&
                    (!anime ||
                      (t.original_language === 'ja' &&
                        t.genre_ids?.includes(16) &&
                        (t.release_date || t.first_air_date) <= today)),
                )
                .map((t) => card(t, type)),
              pages: r.total_pages,
            }
          }),
        )
        const items = []
        for (let n = 0; n < Math.max(...groups.map((g) => g.items.length)); n++) {
          for (const group of groups) if (group.items[n]) items.push(group.items[n])
        }
        res.set('Cache-Control', 'private, max-age=180')
        return res.json({ items, pages: Math.min(500, Math.max(...groups.map((g) => g.pages))) })
      }
      const r = await tmdb(path, {
        page,
        include_adult: false,
        ...(feed === 'search' ? { query: q } : {}),
      })
      const items = r.results
        .filter(
          (t) => !t.adult && t.poster_path && (!t.media_type || ['tv', 'movie'].includes(t.media_type)),
        )
        .map((t) => card(t, t.media_type || (feed === 'tv' ? 'tv' : 'movie')))
      // Let repeat visits reuse public rows, keeping searches out of the browser cache.
      if (feed !== 'search') res.set('Cache-Control', 'private, max-age=180')
      res.json({ items, pages: Math.min(r.total_pages, 500) })
    } catch {
      res
        .status(503)
        .json({
          error:
            feed === 'anime'
              ? 'Anime listings are temporarily unavailable. Please try again later.'
              : 'Live catalog unavailable. Showing the starter selection.',
        })
    }
  })
  app.get('/api/title/:type/:id', async (req, res) => {
    if (!typeId.safeParse(req.params).success) return res.sendStatus(400)
    const { type, id } = req.params
    const local = starter.find((t) => t.type === type && t.id === +id)
    try {
      const r = await titleRecord(type, id)
      if (r.adult) return res.sendStatus(404)
      res.json({ ...local, ...details(r, type) })
    } catch {
      if (local) return res.json(local)
      res.status(404).json({ error: 'Details unavailable for this title.' })
    }
  })
  app.get('/api/episodes/:id/:season', async (req, res) => {
    if (!seasonId.safeParse(req.params).success) return res.sendStatus(400)
    const { id, season } = req.params
    try {
      const r = await tmdb('tv/' + id + '/season/' + season)
      res.json(
        r.episodes.map((t) => ({
          number: t.episode_number,
          title: t.name,
          description: t.overview,
          still: art(t.still_path, 'w300'),
          runtime: t.runtime,
          airDate: t.air_date,
        })),
      )
    } catch {
      const local = episodes[id + '-' + season]
      if (local) return res.json(local)
      res.status(404).json({ error: 'No episodes are available for this season.' })
    }
  })
  // Share the detail request and cache between the title page and the player.
  return async function movieImdbId(id) {
    const local = starter.find((t) => t.type === 'movie' && t.id === +id)
    if (local?.imdbId) return local.imdbId
    const movie = await titleRecord('movie', id)
    if (movie.adult || movie.id !== Number(id)) return null
    return movie.imdb_id
  }
}
