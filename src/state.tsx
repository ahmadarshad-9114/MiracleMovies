import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { api, empty, key, save, stored, type Library, type Title, type Config } from './data'

type AppState = {
  config: Config
  library: Library
  ready: boolean
  change: (kind: keyof Library, item?: Title, saveItem?: boolean) => void
  has: (kind: keyof Library, item: Title) => boolean
}
const Context = createContext<AppState>(null!)
export const useApp = () => useContext(Context)
const localLibrary = () => ({ ...empty, ...stored<Library>('library', empty) })
export function Provider({ children }: { children: ReactNode }) {
  const [library, setLibrary] = useState<Library>(localLibrary)
  const current = useRef(library)
  const [config, setConfig] = useState<Config>({ live: false, movie: false, tv: false })
  const [ready, setReady] = useState(false)
  const [notice, setNotice] = useState('')
  const timeout = useRef(0)
  const notify = useCallback((message: string) => {
    clearTimeout(timeout.current)
    setNotice(message)
    timeout.current = window.setTimeout(() => setNotice(''), 2800)
  }, [])
  useEffect(() => {
    api<Config>('config')
      .then(setConfig)
      .catch(() => notify('Offline · Showing the starter catalog'))
      .finally(() => setReady(true))
    function refreshLibrary(event: StorageEvent) {
      if (event.key === 'miracle.library' || event.key === null) {
        current.current = localLibrary()
        setLibrary(current.current)
      }
    }
    window.addEventListener('storage', refreshLibrary)
    return () => {
      clearTimeout(timeout.current)
      window.removeEventListener('storage', refreshLibrary)
    }
  }, [notify])
  const saved = useMemo(() => new Set(library.list.map(key)), [library.list])
  const has = useCallback(
    (kind: keyof Library, item: Title) => {
      return kind === 'list' ? saved.has(key(item)) : library[kind].some((t) => key(t) === key(item))
    },
    [saved, library],
  )
  const change = useCallback(
    (kind: keyof Library, item?: Title, saveItem?: boolean) => {
      const library = current.current
      const add = item && (saveItem ?? !library[kind].some((t) => key(t) === key(item)))
      let record: Title | undefined
      if (item) {
        const { type, id, title, year, rating, poster, genres, season, episode } = item
        record = { type, id, title, year, rating, poster, genres, season, episode }
      }
      const other = item ? library[kind].filter((t) => key(t) !== key(item)) : []
      const items = add && record ? [record, ...other].slice(0, kind === 'history' ? 100 : 500) : other
      const next = { ...library, [kind]: items }
      current.current = next
      setLibrary(next)
      if (!save('library', next)) {
        notify('Storage unavailable. Changes last for this visit only.')
        return
      }
      if (kind === 'list') notify(add ? 'Added to My List' : 'Removed from My List')
      if (kind === 'liked') notify(add ? 'Added to favorites' : 'Removed from favorites')
      if (kind === 'history' && !add) notify(item ? 'Removed from history' : 'History cleared')
    },
    [notify],
  )
  const value = useMemo(
    () => ({ config, library, ready, change, has }),
    [config, library, ready, change, has],
  )
  return (
    <Context.Provider value={value}>
      {children}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </Context.Provider>
  )
}
