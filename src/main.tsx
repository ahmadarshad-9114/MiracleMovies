import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/manrope/wght.css'
import './styles.css'
import './dialogs.css'
import './mobile.css'
import './streaming.css'
import { Brand, Header } from './Header'
import { Home, Browse } from './Browse'
import { Provider } from './state'
import { TitlePage, Window } from './Dialogs'
import { lightweight } from './performance'

if (lightweight) document.documentElement.classList.add('lightweight')

function Footer() {
  const [about, setAbout] = useState('')
  return (
    <footer className="wrap">
      <Brand />
      <div>
        <Link to="/movies">Movies</Link>
        <Link to="/tv">TV Shows</Link>
        <Link to="/anime">Anime</Link>
        <button onClick={() => setAbout('Privacy')}>Privacy</button>
        <button onClick={() => setAbout('Credits')}>Credits</button>
      </div>
      <small>© {new Date().getFullYear()} MiracleMovies</small>
      {about && (
        <Window close={() => setAbout('')} label={about} variant="small">
          <div className="note">
            <h2>{about}</h2>
            {about === 'Privacy' ? (
              <>
                <p>
                  Your list, favorites, watch history and selected VidRift audio language are stored in
                  this browser. You can remove saved titles, clear history, or clear the site data in
                  your browser.
                </p>
                <p>
                  Live searches can send search terms to TMDB. Artwork, YouTube trailers and third-party
                  players can share your IP address with their providers. Players load when you choose
                  playback. Switching servers loads the selected provider, which may show advertising.
                </p>
              </>
            ) : (
              <>
                <img width={120} src="/tmdb.svg" alt="TMDB" />
                <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
                <p>
                  Starter metadata and artwork via Cinemeta, MetaHub and TMDB. Trailers play through
                  YouTube. All artwork and titles belong to their respective owners.
                </p>
              </>
            )}
          </div>
        </Window>
      )}
    </footer>
  )
}

function App() {
  const location = useLocation()
  const modal = location.pathname.startsWith('/title/')
  let base = location
  while (base.pathname.startsWith('/title/') && base.state?.from) base = base.state.from
  const directTitle = base.pathname.startsWith('/title/')
  const page = base.pathname.startsWith('/title/') ? '/' : base.pathname
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [page])
  return (
    <>
      {!directTitle && <Header />}
      <main>
        {!directTitle && (
          <Routes location={page === '/' ? '/' : base}>
            <Route path="/" element={<Home />} />
            <Route path="/collection/:slug" element={<Browse key={page} />} />
            <Route path="*" element={<Browse key={page} />} />
          </Routes>
        )}
      </main>
      {!directTitle && <Footer />}
      {modal && <TitlePage key={location.key} />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <Provider>
      <App />
    </Provider>
  </BrowserRouter>,
)
