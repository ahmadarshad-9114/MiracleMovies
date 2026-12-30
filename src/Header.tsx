import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  Bookmark,
  ChevronDown,
  ChevronRight,
  History,
  Menu,
  Search,
  UserRound,
  X,
} from 'lucide-react'
import { fresh, genres, path, stored, save, useFeed } from './data'
import { useApp } from './state'
import { artwork } from './performance'

export function Brand() {
  return (
    <Link className="brand" to="/" aria-label="MiracleMovies home">
      <img src="/miracle.svg" alt="" />
      Miracle<span>Movies</span>
    </Link>
  )
}

export function Header() {
  const { config } = useApp()
  const [menu, setMenu] = useState('')
  const [scrolled, setScrolled] = useState(false)
  const location = useLocation()
  const go = useNavigate()
  const ref = useRef<HTMLElement>(null)
  const recent = useFeed(config.live, 'recent').data?.items.slice(0, 4) ?? fresh.slice(0, 4)
  const fingerprint = recent.map((t) => t.id).join(',')
  const [read, setRead] = useState(() => stored('read', ''))
  const toggle = (v: string) => setMenu(menu === v ? '' : v)
  useEffect(() => {
    setMenu('')
  }, [location])
  useEffect(() => {
    let last: boolean | undefined
    function onScroll() {
      const next = window.scrollY > 28
      if (next === last) return
      last = next
      setScrolled(next)
    }
    function outside(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setMenu('')
    }
    function keyboard(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenu('')
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !document.querySelector('dialog[open]') &&
        !['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)
      ) {
        e.preventDefault()
        go('/search')
      }
    }
    onScroll()
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', keyboard)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', keyboard)
      window.removeEventListener('scroll', onScroll)
    }
  }, [go])
  return (
    <header className={scrolled || location.pathname !== '/' ? 'solid' : ''} ref={ref}>
      <div className="topbar wrap">
        <button
          className="mobile-menu icon-btn"
          aria-label="Navigation menu"
          aria-expanded={menu === 'nav'}
          onClick={() => toggle('nav')}
        >
          {menu === 'nav' ? <X /> : <Menu />}
        </button>
        <Brand />
        <nav className={menu === 'nav' ? 'expanded' : ''}>
          <NavLink to="/">Home</NavLink>
          <NavLink to="/movies">Movies</NavLink>
          <NavLink to="/tv">TV Shows</NavLink>
          <NavLink to="/anime">Anime</NavLink>
          <div className="nav-genres">
            <button
              className={location.pathname === '/genres' ? 'active' : ''}
              aria-expanded={menu === 'genre'}
              onClick={() =>
                matchMedia('(max-width: 880px)').matches ? go('/genres') : toggle('genre')
              }
            >
              Genres <ChevronDown size={15} />
            </button>
            {menu === 'genre' && (
              <div className="pop genre-pop">
                <Link className="pop-title" to="/genres">
                  Browse all genres <ChevronRight size={16} />
                </Link>
                {genres.map((g) => (
                  <Link key={g} to={'/genres?genre=' + encodeURIComponent(g)}>
                    {g}
                  </Link>
                ))}
              </div>
            )}
          </div>
          <NavLink to="/my-list">My List</NavLink>
        </nav>
        <div className="tools">
          <button
            className="icon-btn"
            aria-label="Search"
            title="Search (/)"
            onClick={() => go('/search')}
          >
            <Search />
          </button>
          <div className="anchor">
            <button
              className="icon-btn"
              aria-label="Notifications"
              aria-expanded={menu === 'news'}
              onClick={() => {
                toggle('news')
                setRead(fingerprint)
                save('read', fingerprint)
              }}
            >
              <Bell />
              {read !== fingerprint && <i className="unread" />}
            </button>
            {menu === 'news' && (
              <div className="pop news">
                <strong className="pop-title">
                  {config.live ? 'Now playing in theaters' : 'Recent releases'}
                </strong>
                {recent.map((t) => (
                  <Link key={t.id} to={path(t)} state={{ from: location }}>
                    <img
                      decoding="async"
                      src={artwork(t.backdrop, 'notification') || artwork(t.poster, 'poster')}
                      alt=""
                    />
                    <span>
                      {t.title}
                      <small>
                        {t.year} · {t.type === 'tv' ? 'TV Show' : 'Movie'}
                      </small>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div className="anchor">
            <button
              className="icon-btn profile"
              aria-label="Profile menu"
              aria-expanded={menu === 'profile'}
              onClick={() => toggle('profile')}
            >
              <UserRound aria-hidden="true" />
            </button>
            {menu === 'profile' && (
              <div className="pop profile-pop">
                <Link to="/my-list">
                  <Bookmark size={17} />
                  My List
                </Link>
                <Link to="/history">
                  <History size={17} />
                  Watch History
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
