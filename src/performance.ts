import { startTransition, useEffect, useRef, useState } from 'react'

const device = navigator as Navigator & {
  deviceMemory?: number
  connection?: { saveData?: boolean }
}
const handheld = matchMedia('(pointer: coarse), (max-width: 700px)').matches
export const touchOnly = matchMedia('(hover: none)').matches
export const lightweight = Boolean(
  device.connection?.saveData ||
  (device.deviceMemory && device.deviceMemory <= 2) ||
  (handheld && ((device.deviceMemory ?? 8) <= 4 || (device.hardwareConcurrency || 8) <= 4)),
)

// Keep the original URLs in saved lists. Select a smaller CDN variant at display time.
const sizes = {
  poster: lightweight ? 185 : handheld ? 342 : 500,
  landscape: lightweight ? 300 : 780,
  portrait: lightweight ? 500 : 780,
  backdrop: lightweight || handheld ? 780 : 1280,
  logo: lightweight ? 300 : 500,
  episode: handheld || lightweight ? 185 : 300,
  notification: 300,
}
export function artwork(url: string | undefined, kind: keyof typeof sizes) {
  if (!url?.startsWith('https://image.tmdb.org/t/p/')) return url
  return url.replace(/\/w\d+\//, '/w' + sizes[kind] + '/')
}

// Reserve the row's height immediately, then build it just before it is needed.
export function useNearbyRow(eager: boolean) {
  const ref = useRef<HTMLElement>(null)
  const [near, setNear] = useState(eager || !('IntersectionObserver' in window))
  useEffect(() => {
    if (near || !ref.current) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          startTransition(() => setNear(true))
        }
      },
      { rootMargin: lightweight ? '300px 0px' : '600px 0px' },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [near])
  return [ref, near] as const
}

// Add the next group before the visitor reaches the end. Native scrolling and
// focus stay on the same cards, even with hundreds of titles in My List.
const batch = lightweight ? 10 : handheld ? 18 : 56
export function useGridBatch(total: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [limit, setLimit] = useState('IntersectionObserver' in window ? batch : Infinity)
  useEffect(() => {
    if (limit >= total || !ref.current) return
    const last = ref.current.lastElementChild
    if (!last) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect()
          startTransition(() => setLimit((n) => n + batch))
        }
      },
      { rootMargin: '0px 0px 550px' },
    )
    observer.observe(last)
    return () => observer.disconnect()
  })
  return [ref, limit] as const
}

// Native lazy loading may download most of a long horizontal strip on a phone.
// Share one observer per strip and prefetch one screen ahead in either direction.
const strips = new WeakMap<Element, IntersectionObserver>()
export function observePoster(image: HTMLImageElement) {
  const strip = image.closest('.strip')
  if (!strip || !('IntersectionObserver' in window)) {
    image.src = image.dataset.src!
    return
  }
  let observer = strips.get(strip)
  if (!observer) {
    observer = new IntersectionObserver(
      (entries, io) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const img = entry.target as HTMLImageElement
          img.src = img.dataset.src!
          io.unobserve(img)
        }
      },
      { root: strip, rootMargin: '0px 100%' },
    )
    strips.set(strip, observer)
  }
  observer.observe(image)
  return () => observer.unobserve(image)
}
