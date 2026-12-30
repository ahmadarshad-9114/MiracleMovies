import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { createApp } from '../server/app.mjs'

mkdirSync('.work', { recursive: true })
const errors = []
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  headless: true,
})
async function checkSite(env, run) {
  const { app, close } = await createApp(env)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(4000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 180))
  })
  const role = (r, name) => page.getByRole(r, { name, exact: true }).first()
  const click = (name) => role('button', name).click()
  const link = (name) => role('link', name).click()
  const screenshot = async (name) => {
    await page.waitForTimeout(450)
    await page.screenshot({ path: '.work/' + name + '.jpg', quality: 93 })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      'Overflow: ' + name,
    )
  }
  // No third-party media, real credentials or persistent user data in tests.
  await page.route('**/sponsor.webp', (route) =>
    route.fulfill({ path: 'public/art/15239678-poster.webp', contentType: 'image/webp' }),
  )
  page.on('request', (request) => {
    if (/^\/api\/(session|login|logout|register|library)$/.test(new URL(request.url()).pathname))
      errors.push('Unexpected account API request')
  })
  await page.route(/^https:\/\/(player\.example|www\.youtube-nocookie\.com|vidsrc\.sh)\//, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Test player</h1>' }),
  )
  await page.route('https://embed.vidrift.net/**', (route) =>
    route.fulfill({ path: 'tests/vidrift.html', contentType: 'text/html' }),
  )
  try {
    await page.goto(base)
    await run({ page, click, link, role, screenshot, base })
  } catch (e) {
    console.error('Failed at ' + page.url())
    await page.screenshot({ path: '.work/failure.jpg' })
    throw e
  } finally {
    await page.close()
    server.close()
    await close()
  }
}
try {
  await checkSite({}, async ({ page, base, click, role }) => {
    const movie = {
      type: 'movie',
      id: 693134,
      title: 'Test movie without a logo',
      year: 2024,
      poster: '/art/15239678-poster.webp',
      portrait: '/art/15239678-poster.webp',
      backdrop: '/art/15239678-background.webp',
      description: 'An example title.',
      genres: ['Sci-Fi'],
      rating: 8.4,
    }
    const show = { ...movie, type: 'tv', id: 66732, title: 'Test series', trailer: 'abcdefghijk' }
    await page.route('**/api/featured', (route) => route.fulfill({ json: { items: [movie, show] } }))
    await page.goto(base)
    await role('heading', movie.title).waitFor()
    assert.equal(await role('link', 'More Info').getAttribute('href'), '/title/movie/693134')
    const frame = page.locator('.dots button').first()
    const preview = await frame.locator('span').boundingBox()
    assert.equal(preview.height, (await frame.boundingBox()).height)
    await click('Feature ' + show.title)
    assert.equal(await role('link', 'Play Trailer').getAttribute('href'), '/title/tv/66732')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.waitForFunction(
      (src) => document.querySelector('.scene img')?.currentSrc.endsWith(src),
      movie.portrait,
    )
    assert.ok(await frame.locator('span').isHidden())
    await click('Feature ' + movie.title)
    await role('heading', movie.title).waitFor()
    await page.unroute('**/api/featured')
    await page.reload()
    await role('heading', 'Dune: Part Two').waitFor()
    console.log('Passed daily carousel, preview sizing, text-only titles and offline fallback')
  })
  await checkSite({}, async ({ page, click, link, role, screenshot, base }) => {
    await screenshot('desktop')
    await click('Next featured title')
    await role('img', 'Stranger Things').waitFor()
    await screenshot('slide')
    await click('Previous featured title')
    await click('My List')
    await link('My List')
    await role('link', 'Dune: Part Two').waitFor()
    await page.reload()
    await link('Dune: Part Two')
    await click('Favorite')
    await screenshot('detail')
    await click('Close')
    await click('Search')
    await page.getByRole('textbox').fill('Interstellar')
    await link('Interstellar')
    await click('Play Trailer')
    await page.locator('iframe').waitFor()
    assert.match(
      await page.locator('iframe').getAttribute('src'),
      /youtube-nocookie.com\/embed\/zSWdZVtXT7E/,
    )
    assert.ok(await page.locator('iframe').getAttribute('sandbox'))
    await click('Details')
    await page.keyboard.press('Escape')
    await page.locator('dialog').waitFor({ state: 'hidden' })
    assert.match(page.url(), /search\?q=Interstellar/)
    await click('Genres')
    await link('Action')
    await role('heading', 'Browse Genres').waitFor()
    await page.getByLabel('Media type').selectOption('tv')
    await role('link', 'Fallout').waitFor()
    assert.ok(
      (await page.locator('.caption small').allTextContents()).every((s) => s.includes('TV Show')),
    )
    await link('TV Shows')
    await role('heading', 'TV Shows').waitFor()
    await link('Stranger Things')
    await page.getByLabel('Season').selectOption('2')
    await page.getByText('Chapter One: MADMAX', { exact: false }).first().waitFor()
    await screenshot('episodes')
    await click('Close')
    await click('Profile menu')
    assert.deepEqual(await page.locator('.profile-pop > *').allTextContents(), [
      'My List',
      'Watch History',
    ])
    assert.equal(await page.locator('.profile img').count(), 0)
    await page.locator('.profile-pop a[href="/my-list"]').click()
    await role('heading', 'My List').waitFor()
    await page.reload()
    await role('link', 'Dune: Part Two').waitFor()
    await link('Favorites')
    await role('heading', 'Favorites').waitFor()
    await role('link', 'Dune: Part Two').waitFor()
    await page.goto(base)
    await click('Next Trending Now')
    await page.waitForTimeout(720)
    assert.ok(
      await page
        .locator('.strip')
        .first()
        .evaluate((el) => el.scrollLeft > 0),
    )
    await click('Previous Trending Now')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()
    await screenshot('phone')
    await click('Profile menu')
    assert.deepEqual(await page.locator('.profile-pop > *').allTextContents(), [
      'My List',
      'Watch History',
    ])
    assert.ok(await page.locator('.profile svg').isVisible())
    await screenshot('profile-phone')
    await page.keyboard.press('Escape')
    await click('Navigation menu')
    await link('Movies')
    await screenshot('movies-phone')
    await link('F1: The Movie')
    await screenshot('details-phone')
    await click('Close')
    await click('Notifications')
    await screenshot('notifications')
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 320, height: 680 })
    await page.goto(base)
    await screenshot('narrow')
    console.log(
      'Passed navigation, search, lists, season selection, two-link profile, trailer frame, mobile',
    )
  })
  await checkSite(
    {
      MOVIE_EMBED_URL: 'https://player.example/m/{tmdbId}',
      TV_EMBED_URL: 'https://player.example/t/{tmdbId}/{season}/{episode}',
      SPONSOR_NAME: 'Test',
      SPONSOR_URL: 'https://sponsor.example',
      SPONSOR_IMAGE: '/sponsor.webp',
    },
    async ({ page, click, link, role }) => {
      await link('Play Now')
      await page.locator('iframe').waitFor()
      assert.equal(await page.locator('iframe').getAttribute('src'), 'https://player.example/m/693134')
      assert.ok(!(await page.locator('iframe').getAttribute('sandbox')).includes('allow-popups'))
      await click('Close')
      await page.getByRole('heading', { name: 'Continue Watching' }).waitFor()
      const row = page.getByRole('region', { name: 'Continue Watching' })
      const remove = row.getByRole('button', { name: 'Remove from history · Dune: Part Two' })
      const add = row.getByRole('button', { name: 'Add to My List · Dune: Part Two' })
      assert.equal(await row.getByRole('button').count(), 2)
      assert.equal(await remove.evaluate((b) => getComputedStyle(b).opacity), '1')
      await add.click()
      await row.getByRole('button', { name: 'Remove from My List · Dune: Part Two' }).waitFor()
      await remove.click()
      await row.waitFor({ state: 'detached' })
      assert.equal(await page.locator('dialog').count(), 0)
      await page.reload()
      assert.equal(await row.count(), 0)
      await link('My List')
      await role('heading', 'My List').waitFor()
      await role('link', 'Dune: Part Two').waitFor()
      await link('Home')
      await role('heading', 'Trending Now').waitFor()
      assert.equal(await page.locator('.sponsor').count(), 1)
      await link('TV Shows')
      await link('Stranger Things')
      await page.getByLabel('Season').selectOption('2')
      await page.locator('.episode').nth(1).click()
      await page.locator('iframe').waitFor()
      assert.equal(
        await page.locator('iframe').getAttribute('src'),
        'https://player.example/t/66732/2/2',
      )
      await click('Next episode')
      await page.locator('iframe[src$="/2/3"]').waitFor()
      await click('Close')
      await click('Profile menu')
      await link('Watch History')
      await role('heading', 'Watch History').waitFor()
      await page.reload()
      await link('Stranger Things')
      await role('button', 'Play S2 E3').waitFor()
      await click('Close')
      await click('Clear history')
      await click('Confirm clear')
      await page.getByText('No watch history yet').waitFor()
      console.log('Passed simulated embeds, episode history, clearing and sponsor slot')
    },
  )
  await checkSite(
    {
      MOVIE_EMBED_URL: 'https://vidsrc.sh/embed/movie/{imdbId}',
      TV_EMBED_URL: 'https://vidsrc.sh/embed/tv/{tmdbId}/{season}/{episode}',
    },
    async ({ page, link, click, screenshot, role }) => {
      let loads = 0
      page.on('request', (r) => {
        if (r.url().startsWith('https://embed.vidrift.net/')) loads++
      })
      await link('Play Now')
      const movie = page.locator('iframe[src="https://vidsrc.sh/embed/movie/tt15239678"]')
      await movie.waitFor()
      assert.equal(await movie.getAttribute('sandbox'), null)
      assert.equal(loads, 0)
      await click('Audio languages')
      await click('Switch to VidRift')
      const rift = page.locator('.cinema iframe[src^="https://embed.vidrift.net/embed/movie/693134?"]')
      await rift.waitFor()
      assert.equal(await rift.getAttribute('sandbox'), null)
      assert.equal(await page.locator('iframe').count(), 1)
      await page.locator('.audio-switch', { hasText: 'Japanese' }).waitFor()
      await page.evaluate(() => {
        const frame = document.querySelector('.video iframe')
        const data = {
          type: 'vidrift:state',
          tmdbId: '693134',
          audio: '0',
          audios: [{ label: 'Wrong', value: '0' }],
        }
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: 'https://untrusted.invalid',
            source: frame.contentWindow,
            data,
          }),
        )
        window.dispatchEvent(
          new MessageEvent('message', { origin: 'https://embed.vidrift.net', source: window, data }),
        )
      })
      await page.locator('.audio-menu').waitFor()
      assert.deepEqual(
        (await page.locator('.audio-menu [aria-pressed]').allTextContents()).slice(0, 3),
        ['Hindi', 'English', 'Japanese'],
      )
      await screenshot('audio-glass')
      await click('Hindi')
      await page.locator('.audio-switch', { hasText: 'Hindi' }).waitFor()
      assert.equal(
        await page.evaluate(() => JSON.parse(localStorage.getItem('miracle.audioLanguage'))),
        'Hindi',
      )
      await click('Audio languages')
      await click('English')
      await page.getByText('Tap inside the player first', { exact: false }).waitFor()
      await click('English mix')
      await click('Audio languages')
      await page.getByText('No alternate tracks', { exact: false }).waitFor()
      await page.keyboard.press('Escape')
      await page.locator('.audio-menu').waitFor({ state: 'detached' })
      assert.equal(loads, 1)
      await click('VidSrc')
      await movie.waitFor()
      assert.equal(await page.locator('iframe').count(), 1)
      await click('Close')
      await page.setViewportSize({ width: 360, height: 740 })
      await click('Navigation menu')
      await link('Anime')
      await role('heading', 'Anime').waitFor()
      await click('Series')
      await page.route('**/api/episodes/1429/1', (route) =>
        route.fulfill({
          json: Array.from({ length: 357 }, (_, i) => ({
            number: i + 1,
            title: i === 0 ? 'To You, in 2000 Years' : 'Episode ' + (i + 1),
          })),
        }),
      )
      await link('Attack on Titan')
      const range = page.getByLabel('Episode range')
      await range.selectOption('8')
      assert.equal(await page.locator('.episode').count(), 37)
      assert.equal(await page.locator('.episode strong').last().textContent(), '357')
      await range.selectOption('0')
      assert.equal(await page.locator('.episode').count(), 40)
      await click('Play S1 E1')
      await page.locator('iframe[src="https://vidsrc.sh/embed/tv/1429/1/1"]').waitFor()
      await click('VidRift')
      await page.locator('iframe[src*="/embed/tv/1429/1/1?"]').waitFor()
      await page.locator('.audio-switch', { hasText: 'Hindi' }).waitFor()
      await click('Audio languages')
      await screenshot('audio-phone')
      assert.ok(
        await page.evaluate(
          () =>
            document.querySelector('.audio-menu').getBoundingClientRect().top >=
            document.querySelector('.video').getBoundingClientRect().bottom,
        ),
      )
      await click('Close audio options')
      await click('Next episode')
      await page.locator('iframe[src*="/embed/tv/1429/1/2?"]').waitFor()
      await page.locator('.audio-switch', { hasText: 'Hindi' }).waitFor()
      await page
        .frames()
        .find((f) => f.url().startsWith('https://embed.vidrift.net/'))
        .evaluate(() => {
          parent.postMessage({ type: 'vidrift:episode', tmdbId: '1429', season: 1, episode: 3 }, '*')
        })
      await page.locator('.player-foot', { hasText: 'S1 E3' }).waitFor()
      await click('VidSrc')
      await page.locator('iframe[src="https://vidsrc.sh/embed/tv/1429/1/3"]').waitFor()
      assert.equal(
        await page.evaluate(() => JSON.parse(localStorage.getItem('miracle.library')).history.length),
        2,
      )
      await page.setViewportSize({ width: 1440, height: 960 })
      await click('Close')
      await link('TV Shows')
      await link('Game of Thrones')
      await click('Play S1 E1')
      const episode = page.locator('iframe[src="https://vidsrc.sh/embed/tv/1399/1/1"]')
      await episode.waitFor()
      assert.equal(await episode.getAttribute('sandbox'), null)
      console.log(
        'Passed VidSrc default, VidRift switches, track changes, origin checks and anime history',
      )
    },
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
