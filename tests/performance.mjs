// Run after npm run build. The default test is fully local and never plays a stream.
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { createApp } from '../server/app.mjs'
import assert from 'node:assert/strict'

const catalog = process.argv.includes('--live-catalog')
const { app, close } = await createApp({
  TMDB_TOKEN: catalog ? process.env.TMDB_TOKEN : undefined,
  MOVIE_EMBED_URL: 'https://player.example/movie/{tmdbId}',
  TV_EMBED_URL: 'https://player.example/tv/{tmdbId}/{season}/{episode}',
})
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const site = process.argv.includes('--public')
  ? 'https://miraclemovies.netlify.app'
  : 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Mobile Safari/537.36',
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  await cdp.send('Performance.enable')
  const metrics = async () =>
    Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]),
    )
  const imageUrls = new Set()
  const apis = []
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (r) => {
    if (r.resourceType() === 'image') imageUrls.add(r.url())
    if (r.url().includes('/api/')) apis.push(new URL(r.url()).pathname)
  })
  await page.route(/^https:\/\/(player\.example|vidsrc\.sh|www\.youtube-nocookie\.com)\//, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Test player</p>' }),
  )
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 2 })
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4 })
    window.stalls = []
    new PerformanceObserver((s) =>
      window.stalls.push(...s.getEntries().map((t) => Math.round(t.duration))),
    ).observe({ type: 'longtask' })
  })
  await page.goto(site, { waitUntil: 'domcontentloaded' })
  const rail = page.getByRole('region', { name: 'Trending Now' }).locator('.strip')
  await page.locator('.hero .primary').waitFor()
  await rail.locator('.art img').first().waitFor()
  await page.waitForTimeout(2500)
  const initial = await page.evaluate(() => {
    const images = [...document.images].filter((i) => i.naturalWidth)
    const filters = [...document.querySelectorAll('*')].filter(
      (e) => getComputedStyle(e).backdropFilter !== 'none',
    )
    return {
      dom: document.getElementsByTagName('*').length,
      imagesLoaded: images.length,
      imageMP: +(images.reduce((s, i) => s + i.naturalWidth * i.naturalHeight, 0) / 1e6).toFixed(2),
      filteredElements: filters.length,
      longestTaskMs: Math.max(0, ...window.stalls),
    }
  })
  console.log('Initial', { ...initial, imageURLs: imageUrls.size, apis: apis.length })
  assert.ok(initial.imagesLoaded < 20, 'Too many offscreen posters decoded')
  assert.equal(initial.filteredElements, 0)
  await page.screenshot({ path: '.work/low-memory-home.jpg', quality: 94 })
  await page.evaluate(() => window.scrollTo(0, 410))
  await page.waitForTimeout(650)
  await page.evaluate(() => {
    window.stalls = []
  })
  const start = await metrics()
  const swipes = await rail.evaluate(async (el) => {
    let events = 0
    el.addEventListener('scroll', () => events++, { passive: true })
    const positions = []
    for (const x of [730, 1430, 730, 0]) {
      el.scrollTo({ left: x, behavior: 'smooth' })
      await new Promise((r) => setTimeout(r, 850))
      positions.push(Math.round(el.scrollLeft))
    }
    return { positions, events, stalls: window.stalls }
  })
  const end = await metrics()
  const ms = (key) => Math.round((end[key] - start[key]) * 1000)
  console.log('Four horizontal scrolls', {
    taskMs: ms('TaskDuration'),
    scriptMs: ms('ScriptDuration'),
    layoutMs: ms('LayoutDuration'),
    ...swipes,
  })
  assert.ok(swipes.positions[1] > 1100)
  await page.evaluate(() => {
    window.stalls = []
  })
  for (const y of [940, 1510, 2050, 0]) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'smooth' }), y)
    await page.waitForTimeout(850)
  }
  console.log('Vertical scroll long tasks (ms)', await page.evaluate(() => window.stalls))
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.rail .strip')].every(
      (r) => r.querySelector('img')?.naturalWidth > 0,
    ),
  )
  await page.evaluate(() => window.scrollTo(0, 600))
  await rail.evaluate((el) => (el.scrollLeft = 675))
  await page.waitForTimeout(450)
  const offset = await rail.evaluate((el) => el.scrollLeft)
  await page.screenshot({ path: '.work/low-memory-shelves.jpg', quality: 94 })
  await page.evaluate(() => scrollTo(0, 0))
  const play = page.getByRole('link', { name: 'Play Now' })
  await play.click()
  await page.locator('.cinema iframe').waitFor()
  await page.waitForTimeout(600)
  const during = await page.evaluate(() => ({
    backdrop: getComputedStyle(document.querySelector('.cinema'), '::backdrop').backdropFilter,
    playerBlur: getComputedStyle(document.querySelector('.cinema')).backdropFilter,
    background: getComputedStyle(document.querySelector('main')).contentVisibility,
    header: getComputedStyle(document.querySelector('header')).visibility,
  }))
  const count = imageUrls.size
  await page.waitForTimeout(1000)
  console.log('Test player', { ...during, extraImages: imageUrls.size - count })
  assert.equal(during.backdrop, 'none')
  assert.equal(during.playerBlur, 'none')
  assert.equal(during.background, 'hidden')
  assert.equal(during.header, 'hidden')
  assert.equal(imageUrls.size, count)
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('region', { name: 'Continue Watching' }).locator('.card').first().waitFor()
  // Netlify may insert its own badge iframe independently of the media player.
  await page.locator('.cinema').waitFor({ state: 'detached' })
  assert.equal(await page.locator('#root iframe').count(), 0)
  assert.ok(
    Math.abs((await rail.evaluate((el) => el.scrollLeft)) - offset) < 3,
    'A row lost its position during playback',
  )
  const link = rail.locator('.card a').nth(5)
  await link.scrollIntoViewIfNeeded()
  const y = await page.evaluate(() => scrollY)
  await link.click()
  await page.locator('.details .primary').click()
  await page.locator('.cinema iframe').waitFor()
  await page.getByRole('button', { name: 'Details', exact: true }).click()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  await page.waitForTimeout(300)
  assert.ok(Math.abs((await page.evaluate(() => scrollY)) - y) < 4, 'Lost vertical scroll position')
  await page.getByRole('button', { name: 'Navigation menu' }).click()
  await page.getByRole('link', { name: 'Movies', exact: true }).first().click()
  await page.locator('.grid .art img').first().waitFor()
  await page.waitForTimeout(1000)
  await page.screenshot({ path: '.work/low-memory-grid.jpg', quality: 94 })
  const grid = await page.evaluate(() => ({
    cards: document.querySelectorAll('.grid .card').length,
    loaded: [...document.querySelectorAll('.grid img')].filter((i) => i.naturalWidth).length,
  }))
  console.log('Movies grid', grid)
  assert.ok(grid.loaded > 0 && grid.loaded <= 12)
  await page.locator('.grid .card').last().scrollIntoViewIfNeeded()
  await page.waitForFunction((n) => document.querySelectorAll('.grid .card').length > n, grid.cards)
  await page.locator('.grid .card').nth(11).scrollIntoViewIfNeeded()
  await page.waitForFunction(() => document.querySelectorAll('.grid img')[11]?.naturalWidth > 0)
  await page.getByLabel('Sort by').selectOption('rating')
  await page.locator('.grid .card').first().scrollIntoViewIfNeeded()
  const ratings = await page.locator('.grid .rating').allTextContents()
  assert.deepEqual(
    ratings,
    [...ratings].sort((a, b) => Number(b) - Number(a)),
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server.close()
  await close()
}
