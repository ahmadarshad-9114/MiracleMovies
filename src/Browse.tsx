import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock3,
  Flame,
  Heart,
  Info,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react'
import {
  catalog,
  collections,
  featured,
  find,
  fmt,
  genres,
  key,
  path,
  sortDate,
  starterAnime,
  unique,
  useFeed,
  useRequest,
  type Feed,
  type Title,
} from './data'
import { useApp } from './state'
import { artwork, observePoster, touchOnly, useGridBatch, useNearbyRow } from './performance'

export function Rating({ item }: { item: Title }) {
  return item.rating > 0 ? (
    <span className="rating">
      <Star size={16} strokeWidth={1.5} fill="currentColor" />
      {item.rating.toFixed(1)}
    </span>
  ) : null
}
export function Meta({ item }: { item: Title }) {
  return (
    <div className="meta">
      <Rating item={item} />
      {!!item.year && <span>{item.year}</span>}
      <span>{fmt(item)}</span>
      {item.certificate && <em>{item.certificate}</em>}
      {item.genres.length > 0 && (
        <span className="hero-genres">{item.genres.slice(0, 2).join(', ')}</span>
      )}
    </div>
  )
}
export function SaveButton({ item }: { item: Title }) {
  const { has, change } = useApp()
  const saved = has('list', item)
  return (
    <button className="btn secondary" aria-pressed={saved} onClick={() => change('list', item)}>
      {saved ? <Check /> : <Plus />}My List
    </button>
  )
}
function Hero() {
  const { data, loading } = useRequest<{ items: Title[] }>('featured')
  if (loading) {
    return (
      <section aria-label="Featured titles" aria-busy="true" className="hero hero-pending wrap">
        <div />
      </section>
    )
  }
  const daily = data?.items
  return daily?.length ? <Spotlight titles={daily} live /> : <Spotlight titles={featured} />
}

function TitleLogo({ item }: { item: Title }) {
  const [failed, setFailed] = useState(false)
  if (!item.logo || failed) {
    return <span className={item.title.length > 25 ? 'wordmark long' : 'wordmark'}>{item.title}</span>
  }
  return (
    <img
      className="title-logo"
      alt={item.title}
      src={artwork(item.logo, 'logo')}
      decoding="async"
      fetchPriority="high"
      onError={() => setFailed(true)}
    />
  )
}

function Backdrop({ item }: { item: Title }) {
  const [failed, setFailed] = useState<'portrait' | 'backdrop' | 'poster'>()
  const portrait = artwork(item.portrait, 'portrait')
  if (failed === 'poster') return null
  return (
    <picture className="scene" aria-hidden="true">
      {portrait && !failed && <source media="(max-width: 700px)" srcSet={portrait} />}
      <img
        fetchPriority="high"
        decoding="async"
        src={failed === 'backdrop' ? item.poster : artwork(item.backdrop, 'backdrop')}
        alt=""
        onError={(event) => {
          const source = event.currentTarget.currentSrc
          if (source === portrait) setFailed('portrait')
          else setFailed(failed === 'backdrop' ? 'poster' : 'backdrop')
        }}
      />
    </picture>
  )
}

function Spotlight({ titles, live = false }: { titles: Title[]; live?: boolean }) {
  const { config, ready } = useApp()
  const [index, set] = useState(0)
  const item = titles[index]
  const location = useLocation()
  const step = (n: number) => set((i) => (i + titles.length + n) % titles.length)
  const touch = useRef([0, 0])
  const playback = config[item.type] ? 'full' : item.trailer ? 'trailer' : undefined
  return (
    <section
      aria-label="Featured titles"
      className={live ? 'hero daily' : 'hero slide-' + index}
      onTouchStart={(e) => {
        touch.current = [e.touches[0].clientX, e.touches[0].clientY]
      }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - touch.current[0]
        if (
          Math.abs(dx) > 60 &&
          Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - touch.current[1]) * 1.6
        )
          step(dx > 0 ? -1 : 1)
      }}
    >
      <Backdrop item={item} key={key(item)} />
      <div className="hero-inner wrap">
        <div className="intro" key={key(item)}>
          <div className="eyebrow">
            {live ? (
              <>
                <TrendingUp aria-hidden="true" /> Trending today <i />
              </>
            ) : (
              'Featured '
            )}
            {item.type === 'movie' ? 'Movie' : 'TV Series'}
          </div>
          <h1>
            <TitleLogo item={item} />
          </h1>
          <Meta item={item} />
          <p>{item.description}</p>
          <div className="actions">
            {ready ? (
              <Link className="btn primary" to={path(item)} state={{ from: location, play: playback }}>
                {playback ? <Play fill="currentColor" strokeWidth={1.5} /> : <Info />}
                {playback === 'full' ? 'Play Now' : playback ? 'Play Trailer' : 'More Info'}
              </Link>
            ) : (
              <button disabled className="btn primary" aria-busy="true">
                <Play fill="currentColor" />
                Loading…
              </button>
            )}
            <SaveButton item={item} />
            {playback && (
              <Link
                className="circle more"
                aria-label="More info"
                title="More info"
                to={path(item)}
                state={{ from: location }}
              >
                <Info />
              </Link>
            )}
          </div>
        </div>
        <span className="sr-only" aria-live="polite">
          {item.title}
        </span>
        {titles.length > 1 && (
          <div className="pager">
            <button className="circle" aria-label="Previous featured title" onClick={() => step(-1)}>
              <ChevronLeft />
            </button>
            <div className="dots">
              {titles.map((t, i) => (
                <button
                  key={key(t)}
                  onClick={() => set(i)}
                  aria-label={'Feature ' + t.title}
                  aria-current={index === i}
                  title={t.title}
                >
                  <span style={{ backgroundImage: 'url("' + (t.preview || t.backdrop) + '")' }} />
                  <i />
                </button>
              ))}
            </div>
            <button className="circle" aria-label="Next featured title" onClick={() => step(1)}>
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

const Card = memo(function Card({
  item,
  wide = false,
  history,
  saved,
  change,
  inRow = false,
}: {
  item: Title
  wide?: boolean
  history?: 'page' | 'continue'
  saved: boolean
  change: ReturnType<typeof useApp>['change']
  inRow?: boolean
}) {
  const location = useLocation()
  const backdrop = wide && (item.backdrop || find(item)?.backdrop)
  const art = backdrop ? artwork(backdrop, 'landscape') : artwork(item.poster, 'poster')
  return (
    <article className={'card' + (wide ? ' landscape' : '')}>
      <Link to={path(item)} state={{ from: location }} aria-label={item.title}>
        <div className="art">
          {art ? (
            <img
              key={art}
              ref={inRow ? observePoster : undefined}
              data-src={inRow ? art : undefined}
              src={inRow ? undefined : art}
              loading="lazy"
              decoding="async"
              alt=""
            />
          ) : (
            <Clapperboard size={42} />
          )}
          {!wide && <Rating item={item} />}
          {!touchOnly && (
            <div className="peek">
              <span>
                <Play fill="currentColor" />
              </span>
            </div>
          )}
          {wide && <b>{item.title}</b>}
        </div>
        {!wide && (
          <div className="caption">
            <b>{item.title}</b>
            <small>
              {item.year || '—'} <i /> {item.type === 'movie' ? 'Movie' : 'TV Show'}
              {history && item.type === 'tv' && item.season
                ? ' · S' + item.season + ' E' + item.episode
                : ''}
            </small>
          </div>
        )}
      </Link>
      <div className={history === 'continue' ? 'continue-actions' : undefined}>
        {history !== 'page' && (
          <button
            className={'quick' + (saved ? ' saved' : '')}
            aria-label={(saved ? 'Remove from My List' : 'Add to My List') + ' · ' + item.title}
            title={saved ? 'Remove from My List' : 'Add to My List'}
            onClick={() => change('list', item)}
          >
            {saved ? <Check /> : <Plus />}
          </button>
        )}
        {history && (
          <button
            className={'quick' + (saved ? ' saved' : '')}
            aria-label={'Remove from history · ' + item.title}
            title="Remove from watch history"
            onClick={() => change('history', item, false)}
          >
            <X />
          </button>
        )}
      </div>
    </article>
  )
})
export function Grid({ items, history = false }: { items: Title[]; history?: boolean }) {
  const { change, has } = useApp()
  const [ref, limit] = useGridBatch(items.length)
  return (
    <div className="grid" ref={ref}>
      {items.slice(0, limit).map((t) => (
        <Card
          key={key(t)}
          item={t}
          saved={has('list', t)}
          change={change}
          history={history ? 'page' : undefined}
        />
      ))}
    </div>
  )
}

export function Rail({
  title,
  items,
  url,
  wide = false,
  icon = false,
  continueWatching = false,
  feed,
}: {
  title: string
  items: Title[]
  url?: string
  wide?: boolean
  icon?: boolean
  continueWatching?: boolean
  feed?: Feed
}) {
  const { config, ready, change, has } = useApp()
  const [section, near] = useNearbyRow(icon || continueWatching)
  const live = useFeed(near && config.live, feed)
  const data = live.data?.items.length ? live.data.items : items
  const pending = !near || (!!feed && (!ready || live.loading))
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ first: true, last: true })
  const first = data[0]
  const last = data[data.length - 1]
  useEffect(() => {
    const row = ref.current
    if (pending || !row || !first || !last || !matchMedia('(hover: hover)').matches) return
    // Only the two edge crossings can change the desktop arrows. Swiping itself
    // stays in the browser's native scroller without a React scroll handler.
    if (!('IntersectionObserver' in window)) {
      setEdges({ first: false, last: false })
      return
    }
    const start = row.firstElementChild!
    const end = row.lastElementChild!
    setEdges({ first: true, last: true })
    const observer = new IntersectionObserver(
      (entries) => {
        setEdges((previous) => {
          const next = { ...previous }
          for (const entry of entries) {
            if (entry.target === start) next.first = entry.intersectionRatio >= 0.99
            if (entry.target === end) next.last = entry.intersectionRatio >= 0.99
          }
          return previous.first === next.first && previous.last === next.last ? previous : next
        })
      },
      { root: row, threshold: 0.99 },
    )
    observer.observe(start)
    observer.observe(end)
    return () => observer.disconnect()
  }, [pending, first, last])
  function step(d: number) {
    const r = ref.current!
    r.scrollBy({ left: d * r.clientWidth, behavior: 'smooth' })
  }
  return (
    <section ref={section} className="rail" aria-label={title}>
      <div className="rail-head">
        <h2>
          {icon && <Flame className="flame" fill="currentColor" />}
          {title}
        </h2>
        {url && (
          <Link to={url}>
            View All <ChevronRight size={17} />
          </Link>
        )}
      </div>
      <div className="scroller">
        <div className={'strip' + (wide ? ' wides' : '')} ref={ref} aria-busy={pending}>
          {pending ? (
            <div className={'card placeholder' + (wide ? ' landscape' : '')} aria-hidden="true">
              <div className="art" />
              {!wide && (
                <div className="caption">
                  <b>&nbsp;</b>
                  <small>&nbsp;</small>
                </div>
              )}
            </div>
          ) : (
            data.map((t) => (
              <Card
                item={t}
                key={key(t)}
                inRow
                saved={has('list', t)}
                change={change}
                wide={wide}
                history={continueWatching ? 'continue' : undefined}
              />
            ))
          )}
        </div>
        {!pending && !edges.first && (
          <button className="rail-arrow back" aria-label={'Previous ' + title} onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
        )}
        {!pending && !edges.last && (
          <button className="rail-arrow forward" aria-label={'Next ' + title} onClick={() => step(1)}>
            <ChevronRight />
          </button>
        )}
      </div>
    </section>
  )
}

export function Home() {
  const {
    library,
    config: { sponsor },
  } = useApp()
  const recommended = useMemo(() => {
    const liked = library.liked.concat(library.list)
    return liked.length ? recommendations(liked).slice(0, 14) : []
  }, [library.liked, library.list])
  return (
    <>
      <Hero />
      <div className="shelves wrap">
        {!!library.history.length && (
          <Rail title="Continue Watching" wide continueWatching items={library.history} url="/history" />
        )}
        {collections.slice(0, 3).map((c) => (
          <Rail
            key={c.slug}
            title={c.name}
            items={c.items}
            icon={c.slug === 'trending'}
            feed={c.feed}
            url={'/collection/' + c.slug}
          />
        ))}
        {sponsor && (
          <aside className="sponsor">
            <small>Sponsored</small>
            <a href={sponsor.url} rel="sponsored noopener noreferrer" target="_blank">
              <img loading="lazy" src={sponsor.image} alt={sponsor.name} />
            </a>
          </aside>
        )}
        {!!recommended.length && <Rail title="Picked for You" items={recommended} />}
        <Rail title="Popular Anime" items={starterAnime} feed="anime" url="/anime" />
        {collections.slice(3).map((c) => (
          <Rail
            key={c.slug}
            title={c.name}
            items={c.items}
            wide={c.wide}
            feed={c.feed}
            url={'/collection/' + c.slug}
          />
        ))}
      </div>
    </>
  )
}
export function recommendations(liked: Title[]) {
  const seen = new Set(liked.map(key))
  const types = new Set(liked.map((t) => t.type))
  const tags = new Map<string, number>()
  for (const title of liked) {
    for (const tag of title.genres) tags.set(tag, (tags.get(tag) || 0) + 1)
  }
  return catalog
    .filter((m) => !seen.has(key(m)))
    .map((m) => ({
      m,
      score: m.genres.reduce((sum, g) => sum + (tags.get(g) || 0), types.has(m.type) ? 0.5 : 0),
    }))
    .sort((a, b) => b.score - a.score || b.m.rating - a.m.rating)
    .map((r) => r.m)
}

function normalize(text: string) {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}
const searchIndex = catalog.map((t) => ({
  title: t,
  text: normalize([t.title, ...(t.cast || []), t.director, ...t.genres].join(' ')),
}))
export function Browse() {
  const { library, change, config, ready } = useApp()
  const location = useLocation()
  const { slug } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const section = location.pathname.slice(1)
  const collection = collections.find((c) => c.slug === slug)
  const search = section === 'search'
  const anime = section === 'anime'
  const query = params.get('q') || ''
  const normalizedQuery = normalize(query)
  const genre = params.get('genre') || ''
  const [type, setType] = useState('')
  const [sort, setSort] = useState('')
  const [page, setPage] = useState(1)
  const [confirm, setConfirm] = useState(false)
  const browseCatalog = section === 'movies' || section === 'tv' || section === 'genres'
  const media = section === 'movies' ? 'movie' : section === 'tv' ? 'tv' : type
  const feed: Feed | undefined = anime
    ? 'anime'
    : search
      ? query.trim()
        ? 'search'
        : 'trending'
      : (collection?.feed ?? (browseCatalog ? 'discover' : undefined))
  const live = useFeed(config.live, feed, query.trim(), page, genre, media)
  const title =
    collection?.name ||
    (
      {
        'my-list': 'My List',
        movies: 'Movies',
        tv: 'TV Shows',
        anime: 'Anime',
        genres: 'Browse Genres',
        favorites: 'Favorites',
        history: 'Watch History',
        search: 'Search',
      } as Record<string, string>
    )[section]
  const saved = ['my-list', 'favorites', 'history'].includes(section)
  useEffect(() => {
    document.title = (title || 'Not found') + ' | MiracleMovies'
    return () => {
      document.title = 'MiracleMovies — Movies & TV Shows'
    }
  }, [title])
  const fallback = anime
    ? starterAnime
    : section === 'my-list'
      ? library.list
      : section === 'history'
        ? library.history
        : section === 'favorites'
          ? library.liked
          : section === 'movies'
            ? catalog.filter((t) => t.type === 'movie')
            : section === 'tv'
              ? catalog.filter((t) => t.type === 'tv')
              : (collection?.items ??
                (search
                  ? query.trim()
                    ? searchIndex
                        .filter((entry) => entry.text.includes(normalizedQuery))
                        .map((entry) => entry.title)
                    : collections[0].items
                  : catalog))
  const source =
    page > 1 || (anime && live.data)
      ? live.data?.items || []
      : unique([...(live.data?.items || []), ...fallback])
  const pending = !!feed && (!ready || live.loading)
  const results = source.filter(
    (t) => (!genre || t.genres.includes(genre)) && (!type || t.type === type),
  )
  if (sort === 'year') results.sort(sortDate)
  if (sort === 'rating') results.sort((a, b) => b.rating - a.rating)
  if (sort === 'name') results.sort((a, b) => a.title.localeCompare(b.title))
  function update(field: string, value: string) {
    const next = new URLSearchParams(params)
    if (!value) next.delete(field)
    else next.set(field, value)
    setPage(1)
    setParams(next, { replace: search })
  }
  if (!title)
    return (
      <section className="page wrap">
        <h1>Page not found</h1>
        <Link className="btn primary" to="/">
          Back home
        </Link>
      </section>
    )
  return (
    <section className="page wrap">
      {search ? (
        <div className="search-box">
          <Search size={26} />
          <input
            aria-label="Search titles and people"
            autoFocus
            value={query}
            maxLength={100}
            placeholder="Search movies, TV shows, actors..."
            onChange={(e) => update('q', e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') navigate('/')
            }}
          />
          <button
            className="icon-btn"
            aria-label="Clear or close search"
            onClick={() => (query ? update('q', '') : navigate('/'))}
          >
            <X />
          </button>
        </div>
      ) : (
        <h1>{title}</h1>
      )}
      {section === 'genres' && (
        <div className="chips">
          {['', ...genres].map((g) => (
            <button key={g} aria-pressed={g === genre} onClick={() => update('genre', g)}>
              {g || 'All genres'}
            </button>
          ))}
        </div>
      )}
      <div className="filters">
        {search && <h2>{query.trim() ? 'Search results' : 'Trending Now'}</h2>}
        {anime ? (
          <div className="anime-formats" role="group" aria-label="Anime format">
            {[
              ['', 'All anime'],
              ['tv', 'Series'],
              ['movie', 'Movies'],
            ].map(([value, label]) => (
              <button
                key={value}
                aria-pressed={type === value}
                onClick={() => {
                  setType(value)
                  setPage(1)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          !(section === 'movies' || section === 'tv') && (
            <select
              aria-label="Media type"
              value={type}
              onChange={(e) => {
                setType(e.target.value)
                setPage(1)
              }}
            >
              <option value="">All titles</option>
              <option value="movie">Movies</option>
              <option value="tv">TV Shows</option>
            </select>
          )
        )}
        {section !== 'genres' && (
          <select aria-label="Genre" value={genre} onChange={(e) => update('genre', e.target.value)}>
            <option value="">All genres</option>
            {genres
              .filter((g) => !anime || g !== 'Animation')
              .map((g) => (
                <option key={g}>{g}</option>
              ))}
          </select>
        )}
        <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="">{saved ? 'Recently added' : 'Recommended'}</option>
          <option value="year">Newest first</option>
          <option value="rating">Top rated</option>
          <option value="name">A to Z</option>
        </select>
        {section === 'my-list' && !!library.liked.length && (
          <Link className="simple" to="/favorites">
            <Heart size={16} /> Favorites
          </Link>
        )}
        {section === 'history' && !!library.history.length && (
          <button
            className="simple"
            onClick={() => (confirm ? (change('history'), setConfirm(false)) : setConfirm(true))}
          >
            <Trash2 size={16} />
            {confirm ? 'Confirm clear' : 'Clear history'}
          </button>
        )}
      </div>
      {live.error && <p className="muted">{live.error}</p>}
      {pending && <div className="loading">Searching the live catalog…</div>}
      {!!results.length && (!pending || (search && !!query.trim())) ? (
        <Grid
          key={JSON.stringify([page, genre, sort, query, type])}
          items={results}
          history={section === 'history'}
        />
      ) : (
        !pending && (
          <div className="empty">
            {saved ? (
              section === 'my-list' ? (
                <Bookmark />
              ) : section === 'history' ? (
                <Clock3 />
              ) : (
                <Heart />
              )
            ) : (
              <Search />
            )}
            <h2>
              {saved && !source.length
                ? section === 'history'
                  ? 'No watch history yet'
                  : section === 'my-list'
                    ? 'Your list is empty'
                    : 'No favorites yet'
                : 'No matching titles'}
            </h2>
            <p>
              {saved && !source.length
                ? section === 'history'
                  ? 'Movies and episodes you play will appear here.'
                  : section === 'my-list'
                    ? 'Use + My List to save something for later.'
                    : 'Tap the heart on a title to save it here.'
                : 'Try another title or change the filters.'}
            </p>
            <Link className="btn secondary" to="/">
              Explore titles
            </Link>
          </div>
        )
      )}
      {((live.data?.pages || 0) > 1 || page > 1) && (
        <div className="paging">
          <button
            className="circle"
            aria-label="Previous page"
            disabled={page === 1}
            onClick={() => {
              setPage(page - 1)
              window.scrollTo(0, 0)
            }}
          >
            <ArrowLeft />
          </button>
          Page {page}
          <button
            className="circle"
            aria-label="Next page"
            disabled={page >= (live.data?.pages || 0)}
            onClick={() => {
              setPage(page + 1)
              window.scrollTo(0, 0)
            }}
          >
            <ArrowRight />
          </button>
        </div>
      )}
    </section>
  )
}
