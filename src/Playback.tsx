import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Languages, Server, X } from 'lucide-react'
import { save, stored, type Title } from './data'

const origin = 'https://embed.vidrift.net'
const vidSrc = /^https:\/\/vidsrc\.sh\/embed\/(?:movie\/(?:tt\d{7,10}|\d+)|tv\/\d+\/\d+\/\d+)$/

// VidRift accepts TMDB numbering for anime as well as live-action series.
export function riftUrl(item: Title, season: number, episode: number) {
  const numbers = item.type === 'tv' ? [item.id, season, episode] : [item.id]
  if (!numbers.every((n) => Number.isSafeInteger(n) && n > 0)) return ''
  const path = item.type === 'tv' ? 'tv' : 'movie'
  return origin + '/embed/' + path + '/' + numbers.join('/') + '?brandColor=fa243c&autonext=0'
}

type Choice = { value: string; label: string }
type Menu = { audio: string; audios: Choice[]; source: string; sources: Choice[] }
type Field = 'audio' | 'source'

function choices(list: unknown): Choice[] {
  if (!Array.isArray(list)) return []
  return list.slice(0, 100).flatMap((entry) => {
    if (
      typeof entry?.label !== 'string' ||
      !entry.label.trim() ||
      !['string', 'number'].includes(typeof entry.value) ||
      String(entry.value).length > 300
    )
      return []
    return [{ label: entry.label.trim().slice(0, 100), value: String(entry.value) }]
  })
}
function priority({ label }: Choice) {
  if (/\b(hindi|hin)\b|हिन्दी|हिंदी/i.test(label)) return 0
  return /\b(english|eng)\b/i.test(label) ? 1 : 2
}

type Props = {
  item: Title
  url?: string
  error?: string
  trailer: boolean
  rift: boolean
  showAudio?: boolean
  onSwitch?: (showAudio?: boolean) => void
  onEpisode: (season: number, episode: number) => void
  children: ReactNode
}

export function Playback({
  item,
  url,
  error,
  trailer,
  rift,
  showAudio,
  onSwitch,
  onEpisode,
  children,
}: Props) {
  const frame = useRef<HTMLIFrameElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(!!showAudio)
  const [menu, setMenu] = useState<Menu>()
  const [notice, setNotice] = useState('')
  const preferenceTried = useRef(false)
  const pending = useRef<Choice | null>(null)
  const previous = useRef('')

  function send(command: object) {
    frame.current?.contentWindow?.postMessage(command, origin)
  }
  function choose(field: Field, option: Choice) {
    preferenceTried.current = true
    setNotice('')
    pending.current = null
    if (menu?.[field] === option.value) {
      if (field === 'audio') save('audioLanguage', option.label)
    } else {
      if (field === 'audio') pending.current = option
      send({ type: 'vidrift:set', [field]: option.value })
    }
    setOpen(false)
    toggle.current?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    if (!rift) return
    function receive(e: MessageEvent) {
      if (e.origin !== origin || !frame.current || e.source !== frame.current.contentWindow) return
      const data = e.data
      if (!data || (data.tmdbId != null && Number(data.tmdbId) !== item.id)) return
      if (data.type === 'vidrift:episode' && item.type === 'tv') {
        const season = Number(data.season),
          episode = Number(data.episode)
        if (![season, episode].every((n) => Number.isInteger(n) && n > 0 && n <= 9999)) return
        onEpisode(season, episode)
        previous.current = ''
        preferenceTried.current = false
        pending.current = null
        setMenu(undefined)
        setNotice('')
        return
      }
      if (data.type === 'vidrift:command-error' && ['audio', 'source'].includes(data.field)) {
        pending.current = null
        setNotice(
          data.reason === 'click-required'
            ? 'Tap inside the player first, then choose the track again.'
            : 'That option is unavailable. Try another track or source.',
        )
        setOpen(true)
        return
      }
      if (data.type === 'vidrift:wont-play' || data.type === 'vidrift:unreleased') {
        setNotice('Unavailable on VidRift. Try VidSrc.')
        return
      }
      if (data.type !== 'vidrift:state') return
      const next: Menu = {
        audio: String(data.audio ?? ''),
        audios: choices(data.audios),
        source: String(data.source ?? ''),
        sources: choices(data.sources),
      }
      // Ignore changes to time, volume, quality etc. Keep the video mounted.
      const signature = JSON.stringify(next)
      if (previous.current === signature) return
      previous.current = signature
      setMenu(next)
      setNotice('')
      const selected = next.audios.find((t) => t.value === next.audio)
      if (
        selected &&
        pending.current?.value === selected.value &&
        pending.current.label === selected.label
      ) {
        save('audioLanguage', selected.label)
        pending.current = null
      }
      // IDs are specific to a stream. Re-match the chosen label on a new title.
      if (next.audios.length && !preferenceTried.current) {
        preferenceTried.current = true
        const saved = stored('audioLanguage', '')
        const preferred = next.audios.find((t) => t.label === saved)
        if (preferred && preferred.value !== next.audio)
          send({ type: 'vidrift:set', audio: preferred.value })
      }
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [rift, item.id, item.type, onEpisode])

  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (!controls.current?.contains(event.target as Node)) setOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        toggle.current?.focus({ preventScroll: true })
      }
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape)
    }
  }, [open])

  const active = menu?.audios.find((t) => t.value === menu.audio)
  const source = menu?.sources.find((t) => t.value === menu.source)
  function options(field: Field, list: Choice[], value: string) {
    return [...list]
      .sort((a, b) => priority(a) - priority(b))
      .map((option) => (
        <button
          key={option.value}
          aria-pressed={value === option.value}
          onClick={() => choose(field, option)}
        >
          {option.label}
          {value === option.value && <Check size={17} />}
        </button>
      ))
  }
  return (
    <>
      <div className="video">
        {url ? (
          <iframe
            ref={frame}
            key={url}
            title={item.title + (trailer ? ' trailer' : ' player')}
            src={url}
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox={
              !trailer && (rift || vidSrc.test(url))
                ? undefined
                : 'allow-scripts allow-same-origin allow-presentation'
            }
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            onLoad={rift ? () => send({ type: 'vidrift:get-state' }) : undefined}
            onFocus={() => setOpen(false)}
          />
        ) : (
          <p>{error || (trailer ? 'Trailer unavailable.' : 'Loading player…')}</p>
        )}
      </div>
      <div className={onSwitch ? 'playbar' : undefined}>
        {onSwitch && (
          <div className="stream-controls" ref={controls}>
            <span className="server-caption">
              <Server size={16} /> Server
            </span>
            <div className="server-switch" role="group" aria-label="Playback server">
              <button aria-pressed={!rift} onClick={() => rift && onSwitch()}>
                VidSrc
              </button>
              <button aria-pressed={rift} onClick={() => !rift && onSwitch()}>
                VidRift
              </button>
            </div>
            <button
              className="audio-switch"
              ref={toggle}
              aria-label="Audio languages"
              aria-expanded={open}
              aria-controls={open ? 'audio-menu' : undefined}
              onClick={() => setOpen(!open)}
            >
              <Languages size={18} />
              <span>{active?.label || 'Audio'}</span>
              <ChevronDown size={15} />
            </button>
            {open && (
              <section id="audio-menu" className="audio-menu" aria-label="Audio options">
                <div className="audio-heading">
                  <strong>Audio</strong>
                  <button
                    aria-label="Close audio options"
                    onClick={() => {
                      setOpen(false)
                      toggle.current?.focus()
                    }}
                  >
                    <X size={17} />
                  </button>
                </div>
                {!rift ? (
                  <>
                    <p>
                      VidRift lets you choose from available languages. Switching servers may restart
                      playback.
                    </p>
                    <button className="try-rift" onClick={() => onSwitch(true)}>
                      Switch to VidRift
                    </button>
                  </>
                ) : (
                  <>
                    {notice && <p role="status">{notice}</p>}
                    {!menu && !notice && (
                      <p>Waiting for VidRift. Start playback to check available languages.</p>
                    )}
                    {menu &&
                      (menu.audios.length ? (
                        options('audio', menu.audios, menu.audio)
                      ) : (
                        <p>
                          {source?.label && <strong>{source.label} · </strong>}No alternate tracks
                          reported for this source. Check the player’s audio menu or try another source.
                        </p>
                      ))}
                    {menu && menu.sources.length > 1 && (
                      <>
                        <h3>VidRift sources</h3>
                        {options('source', menu.sources, menu.source)}
                      </>
                    )}
                  </>
                )}
              </section>
            )}
          </div>
        )}
        <div className="player-foot">{children}</div>
      </div>
    </>
  )
}
