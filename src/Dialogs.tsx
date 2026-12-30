import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ExternalLink,
  Heart,
  Link2,
  Play,
  Share2,
  X,
} from 'lucide-react'
import { Meta, Rail, SaveButton, recommendations } from './Browse'
import { catalog, fmt, key, useRequest, type Episode, type Title } from './data'
import { useApp } from './state'
import { artwork } from './performance'
import { Playback, riftUrl } from './Playback'

export function Window({
  children,
  close,
  label,
  variant = '',
}: {
  children: ReactNode
  close: () => void
  label: string
  variant?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    if (variant !== 'cinema') return
    // Let the browser skip the catalog subtree while preserving its scroll height.
    const main = document.querySelector('main')!
    main.style.setProperty('--paused-height', main.offsetHeight + 'px')
    document.body.classList.add('watching')
    return () => {
      document.body.classList.remove('watching')
      main.style.removeProperty('--paused-height')
    }
  }, [variant])
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={variant}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-content">
        <button className="circle close" aria-label="Close" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  )
}
type Mode = 'trailer' | 'full' | ''
export function TitlePage() {
  const location = useLocation()
  const go = useNavigate()
  const { config } = useApp()
  const [, , type, id] = location.pathname.split('/')
  const local = catalog.find((t) => t.id === +id && t.type === type)
  const { data, error } = useRequest<Title>(
    !local || config.live ? 'title/' + type + '/' + id : undefined,
  )
  const item = data || local
  const close = () => (location.state?.from ? go(-1) : go('/', { replace: true }))
  useEffect(() => {
    if (!item) return
    document.title = item.title + ' | MiracleMovies'
    return () => {
      document.title = 'MiracleMovies — Movies & TV Shows'
    }
  }, [item])
  return item ? (
    <Details item={item} close={close} initial={location.state?.play || ''} />
  ) : (
    <Window label="Title" close={close} variant="small">
      <div className="empty">{error || 'Loading…'}</div>
    </Window>
  )
}
function Details({ item, close, initial }: { item: Title; close: () => void; initial: Mode }) {
  const { config, library, change, has, ready } = useApp()
  const previous = library.history.find((t) => key(t) === key(item))
  const [mode, set] = useState<Mode>(initial)
  const [rift, setRift] = useState<{ url: string; showAudio?: boolean }>()
  const [range, setRange] = useState<number>()
  const [season, setSeason] = useState(previous?.season || item.seasons?.[0] || 1)
  const [episode, setEpisode] = useState(previous?.episode || 1)
  const [shared, setShared] = useState('')
  const tv = item.type === 'tv'
  const full = config[item.type]
  const switchable = mode === 'full' && full && config.vidrift?.includes(item.type)
  const loved = has('liked', item)
  const { data: episodes, error } = useRequest<Episode[]>(
    tv ? 'episodes/' + item.id + '/' + season : undefined,
  )
  const episodeIndex = episodes?.findIndex((v) => v.number === episode) ?? -1
  const current = episodes?.[episodeIndex]
  // Mount only one group of thumbnails for shows with hundreds of episodes.
  const groupSize = 40
  const group = range ?? Math.floor(Math.max(0, episodeIndex) / groupSize)
  const start = group * groupSize
  const today = new Date().toISOString().slice(0, 10)
  const next = episodes?.find((v) => v.number > episode && (!v.airDate || v.airDate <= today))
  const player = useRequest<{ url: string }>(
    mode === 'full' && full && !rift
      ? 'player/' + item.type + '/' + item.id + '?season=' + season + '&episode=' + episode
      : undefined,
  )
  const url =
    mode === 'full'
      ? rift?.url || player.data?.url
      : item.trailer
        ? 'https://www.youtube-nocookie.com/embed/' + item.trailer + '?autoplay=1&rel=0'
        : undefined
  const tracked = useRef('')
  useEffect(() => {
    const entry = key(item) + '/' + season + '/' + episode
    if (!ready || mode !== 'full' || !url || entry === tracked.current) return
    tracked.current = entry
    change('history', tv ? { ...item, season, episode } : item, true)
  }, [url, mode, ready, episode, season, item, tv, change])
  const syncEpisode = useCallback((s: number, e: number) => {
    // An in-player change has already navigated the frame. Only sync our controls.
    setSeason(s)
    setEpisode(e)
    setRange(undefined)
  }, [])
  const playEpisode = (n: number) => {
    if (rift) setRift({ url: riftUrl(item, season, n) })
    setRange(undefined)
    setEpisode(n)
    set('full')
  }
  async function share() {
    try {
      await navigator.clipboard.writeText(location.href)
      setShared('Link copied')
    } catch {
      setShared(location.href)
    }
  }
  if (mode)
    return (
      <Window label={item.title + ' player'} variant="cinema" close={close}>
        <div className="player-top">
          <button
            className="simple"
            onClick={() => {
              setRift(undefined)
              set('')
            }}
          >
            <ArrowLeft size={19} /> Details
          </button>
          <strong>{item.title}</strong>
        </div>
        <Playback
          key={rift?.url || 'default'}
          item={item}
          url={url}
          error={player.error}
          rift={!!rift}
          showAudio={rift?.showAudio}
          trailer={mode === 'trailer'}
          onSwitch={
            switchable
              ? (showAudio) =>
                  setRift(rift ? undefined : { url: riftUrl(item, season, episode), showAudio })
              : undefined
          }
          onEpisode={syncEpisode}
        >
          {mode === 'trailer' ? (
            <>
              <b>Trailer</b>
              <a
                className="simple"
                rel="noopener noreferrer"
                target="_blank"
                href={'https://www.youtube.com/watch?v=' + item.trailer}
              >
                Open on YouTube <ExternalLink size={16} />
              </a>
            </>
          ) : tv ? (
            <>
              <b>
                S{season} E{episode} {current?.title}
              </b>
              {next && (
                <button className="simple" onClick={() => playEpisode(next.number)}>
                  Next episode <ChevronRight size={18} />
                </button>
              )}
            </>
          ) : (
            <b>{fmt(item)}</b>
          )}
        </Playback>
      </Window>
    )
  return (
    <Window label={item.title} close={close} variant="details">
      <div className="detail-hero">
        <img alt="" decoding="async" src={artwork(item.backdrop, 'backdrop') || item.poster} />
        <div>
          <h2>{item.title}</h2>
          <Meta item={item} />
        </div>
      </div>
      <div className="detail-body">
        <div className="actions">
          {full && (
            <button className="btn primary" onClick={() => set('full')}>
              <Play fill="currentColor" />
              {tv ? 'Play S' + season + ' E' + episode : 'Play Now'}
            </button>
          )}
          {ready && item.trailer && (
            <button className={'btn ' + (full ? 'secondary' : 'primary')} onClick={() => set('trailer')}>
              <Play fill="currentColor" />
              {full ? 'Trailer' : 'Play Trailer'}
            </button>
          )}
          <SaveButton item={item} />
          <button
            className="circle"
            title="Favorite"
            aria-label="Favorite"
            aria-pressed={loved}
            onClick={() => change('liked', item)}
          >
            <Heart fill={loved ? 'currentColor' : 'none'} />
          </button>
          <button className="circle" title="Copy link" aria-label="Copy link" onClick={share}>
            {shared ? <Check /> : <Share2 />}
          </button>
        </div>
        {shared && (
          <p className="shared">
            <Link2 size={16} />
            {shared}
          </p>
        )}
        <p>{item.description || 'No synopsis available.'}</p>
        <div className="credits">
          {!!item.cast?.length && (
            <div>
              <b>Cast</b> {item.cast.join(', ')}
            </div>
          )}
          {item.director && (
            <div>
              <b>Director</b> {item.director}
            </div>
          )}
          <div>
            <b>Genres</b> {item.genres.join(', ')}
          </div>
        </div>
        {tv && (
          <section className="episodes">
            <div className="rail-head">
              <h2>Episodes</h2>
              <select
                aria-label="Season"
                value={season}
                onChange={(e) => {
                  setSeason(+e.target.value)
                  setRange(undefined)
                  setEpisode(1)
                }}
              >
                {(item.seasons || [1]).map((s) => (
                  <option key={s} value={s}>
                    Season {s}
                  </option>
                ))}
              </select>
            </div>
            {!full && <p className="muted">Episode playback is currently unavailable.</p>}
            {episodes && episodes.length > groupSize && (
              <select
                className="episode-range"
                aria-label="Episode range"
                value={group}
                onChange={(e) => setRange(Number(e.target.value))}
              >
                {Array.from({ length: Math.ceil(episodes.length / groupSize) }, (_, i) => (
                  <option value={i} key={i}>
                    Episodes {episodes[i * groupSize].number}–
                    {episodes[Math.min(episodes.length, (i + 1) * groupSize) - 1].number}
                  </option>
                ))}
              </select>
            )}
            <div className="episode-list" key={season + '-' + group}>
              {error ||
                episodes?.slice(start, start + groupSize).map((ep) => (
                  <button
                    key={ep.number}
                    className="episode"
                    disabled={!full || (!!ep.airDate && ep.airDate > today)}
                    onClick={() => playEpisode(ep.number)}
                  >
                    <strong>{ep.number}</strong>
                    {ep.still && (
                      <img loading="lazy" decoding="async" src={artwork(ep.still, 'episode')} alt="" />
                    )}
                    <span>
                      {ep.title}
                      {ep.description && <small>{ep.description}</small>}
                    </span>
                    {ep.runtime && <small>{ep.runtime}m</small>}
                    {full && <Play size={18} />}
                  </button>
                )) ||
                'Loading episodes…'}
            </div>
          </section>
        )}
        <Rail title="More Like This" wide items={recommendations([item]).slice(0, 10)} />
      </div>
    </Window>
  )
}
