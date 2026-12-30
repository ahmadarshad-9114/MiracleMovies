import { useEffect, useState } from 'react'
import starter from './catalog.json'

export type Kind = 'movie' | 'tv'
export interface Title {
  type: Kind
  id: number
  title: string
  poster: string
  preview?: string
  portrait?: string
  year: number
  genres: string[]
  rating: number
  backdrop?: string
  logo?: string
  description?: string
  trailer?: string
  seasons?: number[]
  runtime?: number
  cast?: string[]
  director?: string
  certificate?: string
  season?: number
  episode?: number
}
export interface Episode {
  number: number
  title: string
  description?: string
  still?: string
  runtime?: number
  airDate?: string
}
export type Config = {
  live: boolean
  movie: boolean
  tv: boolean
  vidrift?: Kind[]
  sponsor?: { name: string; url: string; image: string }
}
export type Library = Record<'list' | 'history' | 'liked', Title[]>
export const catalog = starter as Title[]
export const key = (t: Title) => t.type + '-' + t.id
export const find = (t: Title) => catalog.find((c) => key(c) === key(t))
export const path = (t: Title) => '/title/' + t.type + '/' + t.id
export const genres = [...new Set(catalog.flatMap((t) => t.genres))].sort()
export const fmt = (t: Title) =>
  t.type === 'tv'
    ? t.seasons?.length
      ? t.seasons.length + ' Season' + (t.seasons.length === 1 ? '' : 's')
      : 'TV Show'
    : t.runtime
      ? [
          Math.floor(t.runtime / 60) ? Math.floor(t.runtime / 60) + 'h' : '',
          t.runtime % 60 ? (t.runtime % 60) + 'm' : '',
        ]
          .filter(Boolean)
          .join(' ')
      : 'Movie'
export function unique(items: Title[]) {
  const seen = new Set<string>()
  return items.filter((t) => !seen.has(key(t)) && seen.add(key(t)))
}
export const featured = [0, 2, 1, 3, 6].map((i) => catalog[i])
export type Feed = 'trending' | 'tv' | 'movies' | 'top' | 'recent' | 'search' | 'discover' | 'anime'
export const starterAnime = catalog.filter((t) => t.type === 'tv' && t.id === 1429)
type Collection = { slug: string; name: string; items: Title[]; feed?: Feed; wide?: boolean }
const picks = (...ids: number[]) => ids.map((i) => catalog[i])
export const collections: Collection[] = [
  {
    slug: 'trending',
    name: 'Trending Now',
    feed: 'trending',
    items: picks(2, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 0, 15, 16, 17),
  },
  {
    slug: 'movies',
    name: 'Popular Movies',
    feed: 'movies',
    items: picks(8, 9, 36, 12, 0, 16, 14, 15, 33, 41, 51, 52, 5, 1, 6, 32, 35, 39),
  },
  {
    slug: 'tv',
    name: 'Popular TV Shows',
    feed: 'tv',
    items: unique([...picks(19, 18, 21, 10, 20, 13, 7, 22), ...catalog.filter((t) => t.type === 'tv')]),
  },
  {
    slug: 'action',
    name: 'Nonstop Action',
    wide: true,
    items: picks(36, 43, 41, 14, 8, 1, 49, 44, 35, 56),
  },
  {
    slug: 'top',
    name: 'Top Rated',
    feed: 'top',
    items: [...catalog].sort((a, b) => b.rating - a.rating).slice(0, 20),
  },
  {
    slug: 'worlds',
    name: 'Other Worlds',
    items: picks(37, 32, 46, 33, 5, 38, 18, 7, 0, 34, 63, 9, 61, 62),
  },
]
export const sortDate = (a: Title, b: Title) => b.year - a.year
export const fresh = [...catalog].sort(sortDate)
export const empty: Library = { list: [], liked: [], history: [] }
export async function api<T>(url: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch('/api/' + url, { signal, credentials: 'omit' })
  const data = await r.json().catch(() => null)
  if (!r.ok || !data) throw new Error(data?.error || 'Could not load this content. Please try again.')
  return data
}
export function stored<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem('miracle.' + key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem('miracle.' + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
export function useRequest<T>(url?: string, delay = 0) {
  const [state, set] = useState<{ url?: string; data?: T; error?: string }>({})
  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    const handle = setTimeout(
      () =>
        api<T>(url, controller.signal)
          .then((data) => set({ url, data }))
          .catch((e) => {
            if (!controller.signal.aborted) set({ url, error: e.message })
          }),
      delay,
    )
    return () => {
      clearTimeout(handle)
      controller.abort()
    }
  }, [url, delay])
  return { ...(state.url === url ? state : {}), loading: !!url && url !== state.url }
}
export function useFeed(enabled: boolean, feed?: Feed, query = '', page = 1, genre = '', media = '') {
  const params = new URLSearchParams({ feed: feed || '', page: String(page) })
  if (query) params.set('q', query)
  if (feed === 'discover' || feed === 'anime') {
    if (genre) params.set('genre', genre)
    if (media) params.set('media', media)
  }
  const url = enabled && feed ? 'catalog?' + params : undefined
  return useRequest<{ items: Title[]; pages: number }>(url, query ? 300 : 0)
}
