import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createApp } from '../server/app.mjs'
import titles from '../src/catalog.json' with { type: 'json' }
import episodes from '../server/episodes.json' with { type: 'json' }
import { existsSync } from 'node:fs'

async function serve(t, env = {}, request, database) {
  const { app, close } = await createApp(env, { database, request })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await close()
  })
  const base = 'http://127.0.0.1:' + server.address().port
  return {
    get: (path, cookie = '') => fetch(base + path, { headers: { cookie } }),
    post: (path, body, cookie = '', origin = base) =>
      fetch(base + '/api/' + path, {
        method: 'POST',
        headers: { cookie, origin, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
  }
}

test('every local title has artwork, valid metadata and episode listings', () => {
  assert.equal(titles.length, new Set(titles.map((t) => t.type + t.id)).size)
  for (const t of titles) {
    assert.ok(t.title && t.id && t.description && t.year && t.rating && t.genres.length, t.title)
    assert.ok(existsSync('public' + t.poster) && existsSync('public' + t.backdrop))
    if (t.type === 'tv') for (const s of t.seasons) assert.ok(episodes[t.id + '-' + s]?.length)
    else assert.ok(t.runtime > 0, t.title)
  }
})
test('defaults have no ads, no external embeds except trailers, and protect local files', async (t) => {
  const { get, post } = await serve(t)
  const cfg = await get('/api/config')
  assert.deepEqual(await cfg.json(), { live: false, movie: false, tv: false, sponsor: null })
  assert.match(cfg.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.match(cfg.headers.get('content-security-policy'), /script-src 'self';/)
  assert.equal(cfg.headers.get('x-powered-by'), null)
  assert.equal((await get('/api/player/movie/1')).status, 404)
  for (const path of ['/.env', '/server/index.mjs', '/data/miracle.sqlite', '/.gitignore'])
    assert.notEqual((await get(path)).status, 200)
  assert.equal((await post('login', {}, '', 'https://unrelated.example')).status, 403)
  assert.equal((await get('/api/session')).status, 404)
  for (const path of ['login', 'register', 'logout', 'library'])
    assert.equal((await post(path, {})).status, 404)
  assert.equal((await get('/api/title/movie/693134').then((r) => r.json())).title, 'Dune: Part Two')
  assert.equal((await get('/api/episodes/66732/1').then((r) => r.json())).length, 8)
})
test('legacy accounts remain isolated when explicitly activated', async (t) => {
  const { get, post } = await serve(t, {}, undefined, ':memory:')
  const profile = { username: 'TestUser', password: 'a very long local test password' }
  const registered = await post('register', profile)
  assert.equal(registered.status, 200)
  const header = registered.headers.get('set-cookie')
  assert.match(header, /HttpOnly/)
  assert.match(header, /SameSite=Lax/)
  const cookie = header.split(';')[0]
  const item = { ...titles[2], episode: 4, season: 1 }
  assert.equal(
    (
      await post(
        'library',
        { kind: 'list', item: { ...item, poster: 'https://malicious.example/p.png' }, action: 'save' },
        cookie,
      )
    ).status,
    400,
  )
  for (let kind of ['history', 'list', 'liked'])
    assert.equal((await post('library', { kind, action: 'save', item }, cookie)).status, 200)
  const data = await get('/api/session', cookie).then((r) => r.json())
  assert.equal(data.library.history[0].episode, 4)
  assert.equal(data.library.list[0].id, item.id)
  assert.equal(data.library.liked.length, 1)
  assert.equal((await get('/api/session').then((r) => r.json())).library.list.length, 0)
  const second = await post('register', { ...profile, username: 'OtherViewer' })
  const secondCookie = second.headers.get('set-cookie').split(';')[0]
  assert.equal((await get('/api/session', secondCookie).then((r) => r.json())).library.list.length, 0)
  await post('logout', {}, cookie)
  assert.equal((await get('/api/session', cookie).then((r) => r.json())).username, null)
  assert.equal((await post('login', { ...profile, password: 'wrong password' })).status, 401)
  const logged = await post('login', profile)
  assert.equal((await logged.json()).library.history.length, 1)
  const newCookie = logged.headers.get('set-cookie').split(';')[0]
  await post('library', { kind: 'history', action: 'clear' }, newCookie)
  assert.equal((await get('/api/session', newCookie).then((r) => r.json())).library.history.length, 0)
})
test('provider URLs accept numeric ids only and use fixed HTTPS origins', async (t) => {
  await assert.rejects(createApp({ MOVIE_EMBED_URL: 'http://insecure.example/{tmdbId}' }))
  await assert.rejects(createApp({ TV_EMBED_URL: 'https://example.org/{tmdbId}' }))
  const { get } = await serve(t, {
    MOVIE_EMBED_URL: 'https://player.example/m/{tmdbId}',
    TV_EMBED_URL: 'https://player.example/s/{tmdbId}?s={season}&e={episode}',
  })
  const response = await get('/api/player/tv/6?season=2&episode=8')
  assert.equal((await response.json()).url, 'https://player.example/s/6?s=2&e=8')
  assert.match(
    response.headers.get('content-security-policy'),
    /frame-src https:\/\/www.youtube-nocookie.com https:\/\/player.example/,
  )
  assert.equal((await get('/api/player/tv/6?season=bad')).status, 400)
})
test('VidRift is an opt-in second frame for configured VidSrc formats only', async (t) => {
  const { get } = await serve(t, {
    MOVIE_EMBED_URL: 'https://vidsrc.sh/embed/movie/{imdbId}',
    TV_EMBED_URL: 'https://other.example/{tmdbId}/{season}/{episode}',
  })
  const response = await get('/api/config')
  assert.deepEqual((await response.json()).vidrift, ['movie'])
  assert.match(
    response.headers.get('content-security-policy'),
    /frame-src [^;]*https:\/\/embed\.vidrift\.net/,
  )
  assert.equal(
    (await get('/api/player/movie/693134').then((r) => r.json())).url,
    'https://vidsrc.sh/embed/movie/tt15239678',
  )
  const offline = await serve(t)
  assert.doesNotMatch(
    (await offline.get('/api/config')).headers.get('content-security-policy'),
    /vidrift/,
  )
})
test('anime only includes released Japanese animation, interleaves formats and supports filters', async (t) => {
  const queries = []
  const { get } = await serve(t, { TMDB_TOKEN: 'test-token' }, async (address) => {
    const u = new URL(address)
    queries.push(u)
    const show = u.pathname.endsWith('/tv')
    const title = {
      id: 42,
      poster_path: '/art.jpg',
      original_language: 'ja',
      genre_ids: [16, show ? 10759 : 28],
      ...(show
        ? { name: 'Series', first_air_date: '2021-01-01' }
        : { title: 'Film', release_date: '2022-01-01' }),
    }
    return Response.json({
      results: [
        title,
        { ...title, adult: true },
        { ...title, original_language: 'en' },
        { ...title, genre_ids: [28] },
        { ...title, release_date: '2999-01-01' },
      ],
      total_pages: 5,
    })
  })
  const all = await get('/api/catalog?feed=anime')
  assert.deepEqual(
    (await all.json()).items.map((i) => i.type),
    ['tv', 'movie'],
  )
  assert.equal(queries.length, 2)
  for (const q of queries) {
    assert.equal(q.searchParams.get('with_genres'), '16')
    assert.equal(q.searchParams.get('with_original_language'), 'ja')
    assert.equal(q.searchParams.get('include_adult'), 'false')
  }
  const filtered = await get('/api/catalog?feed=anime&media=tv&genre=Action&page=2')
  assert.deepEqual(
    (await filtered.json()).items.map((i) => i.title),
    ['Series'],
  )
  assert.equal(queries[2].searchParams.get('with_genres'), '16,10759')
  assert.equal(queries[2].searchParams.get('page'), '2')
})
test('an IMDb movie template shares TMDB detail data and rejects invalid provider IDs', async (t) => {
  const movie = 'https://player.example/embed/movie/{imdbId}'
  await assert.rejects(createApp({ MOVIE_EMBED_URL: movie + '/{tmdbId}' }))
  await assert.rejects(createApp({ TV_EMBED_URL: movie + '/{season}/{episode}' }))
  let calls = 0
  const { get } = await serve(
    t,
    {
      TMDB_TOKEN: 'example-read-token',
      MOVIE_EMBED_URL: movie,
      TV_EMBED_URL: 'https://player.example/embed/tv/{tmdbId}/{season}/{episode}',
    },
    async (address, options) => {
      calls++
      assert.equal(options.headers.Authorization, 'Bearer example-read-token')
      const id = Number(new URL(address).pathname.split('/').at(-1))
      return Response.json({
        id,
        title: 'Movie',
        imdb_id: id === 68721 ? 'tt1300854' : 'tt1300854?bad=1',
      })
    },
  )
  const url = async (path) => (await get('/api/player/' + path).then((r) => r.json())).url
  assert.equal(await url('movie/693134'), 'https://player.example/embed/movie/tt15239678')
  assert.equal(await url('tv/1399?season=1&episode=1'), 'https://player.example/embed/tv/1399/1/1')
  assert.equal(calls, 0)
  await get('/api/title/movie/68721')
  assert.equal(await url('movie/68721'), 'https://player.example/embed/movie/tt1300854')
  assert.equal(calls, 1)
  assert.equal((await get('/api/player/movie/333')).status, 404)
})
test('live metadata uses server credentials, filtering and caching', async (t) => {
  let calls = 0
  const { get } = await serve(t, { TMDB_TOKEN: 'private-token' }, async (url, opts) => {
    calls++
    assert.equal(opts.headers.Authorization, 'Bearer private-token')
    assert.ok(url.startsWith('https://api.themoviedb.org/3/search/multi?'))
    return Response.json({
      results: [
        { media_type: 'movie', title: 'Demo', id: 22, poster_path: '/test.jpg', genre_ids: [28] },
        { media_type: 'person', id: 33 },
        { media_type: 'tv', id: 44, adult: true, poster_path: '/test.jpg' },
      ],
      total_pages: 1,
    })
  })
  assert.ok(!(await get('/api/config').then((r) => r.text())).includes('private-token'))
  for (let i = 0; i < 2; i++) {
    const data = await get('/api/catalog?feed=search&q=Demo').then((r) => r.json())
    assert.equal(data.items.length, 1)
    assert.deepEqual(data.items[0].genres, ['Action'])
  }
  assert.equal(calls, 1)
  assert.equal((await get('/api/catalog?feed=search')).status, 400)
  assert.equal((await get('/api/catalog?feed=other')).status, 400)
})
test('daily spotlight keeps rank order, both formats and only released titles with artwork', async (t) => {
  const movie = (id) => ({
    id,
    media_type: 'movie',
    title: 'Film ' + id,
    release_date: '2023-10-01',
    poster_path: '/poster.jpg',
    backdrop_path: '/scene.jpg',
    overview: 'A film.',
  })
  const show = (id) => ({
    ...movie(id),
    media_type: 'tv',
    title: undefined,
    name: 'Series ' + id,
    release_date: undefined,
    first_air_date: '2021-04-19',
  })
  let calls = 0
  const { get } = await serve(t, { TMDB_TOKEN: 'test-token' }, async (address, options) => {
    calls++
    const url = new URL(address)
    assert.equal(options.headers.Authorization, 'Bearer test-token')
    if (url.pathname === '/3/trending/all/day')
      return Response.json({
        results: [
          { ...movie(90), adult: true },
          { ...movie(91), release_date: '2999-10-03' },
          { ...movie(92), backdrop_path: null },
          { ...movie(93), media_type: 'person' },
          movie(1),
          movie(1),
          movie(2),
          movie(3),
          movie(4),
          movie(5),
          show(1),
          show(2),
        ],
      })
    const id = Number(url.pathname.split('/').at(-1))
    if (url.pathname === '/3/movie/3') return new Response(null, { status: 503 })
    return Response.json({
      id,
      runtime: 102,
      images: {
        posters: [
          { file_path: '/lettering.jpg', iso_639_1: 'en', aspect_ratio: 0.67, width: 1040 },
          { file_path: '/clean.jpg', iso_639_1: null, aspect_ratio: 0.67, width: 1040 },
        ],
        logos: [
          { file_path: '/first.png', iso_639_1: 'fr', aspect_ratio: 3, width: 900 },
          { file_path: '/title.png', iso_639_1: 'en', aspect_ratio: 3, width: 900 },
        ],
      },
    })
  })
  const r = await get('/api/featured')
  assert.equal(r.status, 200)
  const { items } = await r.json()
  assert.deepEqual(
    items.map((t) => t.title),
    ['Film 1', 'Film 2', 'Film 3', 'Series 1', 'Series 2'],
  )
  assert.equal(items[0].runtime, 102)
  assert.equal(items[0].logo, 'https://image.tmdb.org/t/p/w500/title.png')
  assert.equal(items[0].preview, 'https://image.tmdb.org/t/p/w300/scene.jpg')
  assert.equal(items[0].portrait, 'https://image.tmdb.org/t/p/w780/clean.jpg')
  assert.equal(items[2].logo, undefined)
  assert.equal(calls, 6)
  assert.ok(!JSON.stringify(items).includes('test-token'))
})
test('spotlight uses the starter selection when there is no live catalog or TMDB is offline', async (t) => {
  const offline = await serve(t)
  assert.deepEqual(await offline.get('/api/featured').then((r) => r.json()), { items: [] })
  const failed = await serve(t, { TMDB_TOKEN: 'private-token' }, async () => {
    throw new Error('offline')
  })
  const response = await failed.get('/api/featured')
  assert.equal(response.status, 503)
  assert.equal(response.headers.get('cache-control'), 'no-store')
})
test('TMDB v3 discovery maps movie and TV genres and fetches detailed records', async (t) => {
  const credential = 'a'.repeat(32)
  const { get } = await serve(t, { TMDB_TOKEN: credential }, async (address) => {
    const url = new URL(address)
    assert.equal(url.searchParams.get('api_key'), credential)
    if (url.pathname === '/3/tv/123')
      return Response.json({
        name: 'Space',
        id: 123,
        seasons: [{ season_number: 1, episode_count: 3 }],
        videos: { results: [{ site: 'YouTube', type: 'Trailer', key: 'abcdefghijk' }] },
        genres: [{ id: 10765 }],
        first_air_date: '2025-01-01',
      })
    if (url.pathname === '/3/tv/123/season/1')
      return Response.json({ episodes: [{ name: 'One', episode_number: 1 }] })
    assert.equal(url.searchParams.get('page'), '2')
    const code = url.pathname === '/3/discover/movie' ? 878 : 10765
    assert.equal(url.searchParams.get('with_genres'), String(code))
    return Response.json({
      results: [{ id: 123, name: 'Space', poster_path: '/test.jpg', genre_ids: [code] }],
      total_pages: 4,
    })
  })
  const found = await get('/api/catalog?feed=discover&genre=Sci-Fi&page=2').then((r) => r.json())
  assert.deepEqual(
    found.items.map((t) => t.type),
    ['movie', 'tv'],
  )
  assert.equal(found.pages, 4)
  const show = await get('/api/title/tv/123').then((r) => r.json())
  assert.equal(show.trailer, 'abcdefghijk')
  assert.deepEqual(show.seasons, [1])
  const eps = await get('/api/episodes/123/1').then((r) => r.json())
  assert.equal(eps[0].title, 'One')
})
