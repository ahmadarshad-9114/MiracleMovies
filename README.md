# MiracleMovies

A React and TypeScript streaming catalog with a Node.js server, Express and a Vite production build. The [live site](https://miraclemovies.netlify.app) runs on Netlify. The Windows launcher serves a separate local copy.

## Open the site on Windows

1. Double-click **Start MiracleMovies.cmd** in this folder if the site isn't already running.
2. Open [MiracleMovies](http://localhost:3000) in your browser. Keep the launcher open. Ctrl+C stops the foreground server.
3. Edit **C:\MiracleMovies\.env** in a text editor. Save it as plain text without adding a .txt extension. The Windows launcher watches that file. Give the server a moment to restart, then refresh the page.

Use the same hostname each time. Localhost and 127.0.0.1 have separate cookies and browser storage. If the server says the port is busy, check whether the site is already running.

## Connect the catalog and player

The 64 starter titles, metadata, images and episode listings are available locally. Trailers require a network connection. The homepage features up to five released movies and series from TMDB's daily trends. It keeps the highest eligible title first and reserves two spots for each format when available. The original curated selection appears when the daily feed is unavailable. Dynamic shelves, searches, detailed metadata and genre discovery also use TMDB when connected.

The local server reads `.env`. The live site uses the corresponding environment variables in Netlify.

| Setting in .env | Value |
| --- | --- |
| `TMDB_TOKEN` | Your [TMDB read access token or 32-character v3 key](https://www.themoviedb.org/settings/api), without a Bearer prefix. |
| `MOVIE_EMBED_URL` | The full HTTPS player URL with `{imdbId}` for an IMDb title ID including the tt prefix, or `{tmdbId}` for a numeric TMDB ID. |
| `TV_EMBED_URL` | The full HTTPS episode player URL with `{tmdbId}`, `{season}` and `{episode}` instead of the three numbers. |

Illustrative values only. Replace the example domains and paths with the exact player formats from your authorized provider. Keep the braces around each placeholder.

```dotenv
TMDB_TOKEN=
MOVIE_EMBED_URL=https://player.example/movie/{tmdbId}
TV_EMBED_URL=https://player.example/tv/{tmdbId}/{season}/{episode}
```

Keep the TMDB credential private. Never put secrets in embed URLs, client code, a public directory or a variable beginning with VITE_. Player URLs are visible in the browser. A provider that requires private API credentials or signed links needs a server-side integration. Only configure a trusted, separate player origin.

The main action switches from **Play Trailer** to **Play Now** for each configured media type. Provider availability, individual title rights, caption languages, playback quality, advertisements inside the iframe and resume time depend on your provider. History remembers the last opened title and episode. No playback time is inferred.

When the configured player uses `https://vidsrc.sh`, VidSrc opens by default. Selecting **VidRift** replaces the current player and may restart playback. No extra key is required. **Audio** shows available tracks, with Hindi and English first when present. The browser remembers the selected track label after the player confirms the choice. Sources can have different audio options.

The configured VidSrc URLs and [VidRift's public embeds](https://vidrift.net/) require frames without the sandbox attribute. Both can show third-party ads, open pop-ups or navigate after interaction. Trailers and other embeds retain the sandbox. The site only accepts VidRift messages from the active player on `https://embed.vidrift.net`.

## Browse and save

- Open **Anime** at `/anime` to browse Japanese-language animated movies and series from TMDB. Both players use TMDB season and episode numbering. Long seasons have a range selector so only 40 episodes render at a time.

- Select a scene preview or an arrow on desktop. On a phone, swipe the feature or tap a dot. Select the information icon or a poster to see details, cast, recommendations and seasons.
- Use the search icon or press **/**. Starter search also matches cast, directors and genre names. Live search shows movie and TV matches.
- The profile icon opens **My List** and **Watch History**. No login is needed. The heart saves favorites, which you can find inside My List.
- Lists and history are stored in this browser on this device. Clearing site data removes them. Existing account databases are untouched and the default server has no account routes.
- **Watch history** is for full player launches. Trailers do not create history. Use the × beside the save button in **Continue Watching** to remove a title or open **Watch History** to clear all entries.

## Optional sponsorship

The default is ad-free on the site itself. To enable a single static banner after the third main shelf, put a 728 by 90 pixel image or a 2x equivalent in `public/sponsor.webp`, set the three fields below and run `npm.cmd run build`. The banner reserves space, has a Sponsored label and opens its destination only when clicked. It never appears inside the viewing dialog. No ad scripts, pop-ups, tracking pixels or automatic redirects are added.

```dotenv
SPONSOR_NAME=Sponsor name
SPONSOR_URL=https://sponsor.example/
SPONSOR_IMAGE=/sponsor.webp
```

Clear SPONSOR_NAME to disable it. Check how ads and redirects behave inside a third-party player separately.

## Development

Run in PowerShell from `C:\MiracleMovies`. Use a current Node.js version 24.11+ or 26 with npm. The checked-in lockfile pins package versions.

| Command | Purpose |
| --- | --- |
| `npm.cmd ci` | Install dependencies on a fresh machine. |
| `npm.cmd run build` | Check TypeScript and build the UI into dist. Run after UI or public asset changes. |
| `npm.cmd run local` | Serve the built app with .env watching on Windows. |
| `npm.cmd start` | Serve the built app with settings read once. Restart after .env changes. |
| `npm.cmd run dev` | Development server on loopback. Refresh after UI edits. |
| `npm.cmd test` | Run server, access control and catalog tests. |
| `npm.cmd run test:ui` | Test the built app in headless Chrome with simulated player frames and browser-local storage. |
| `npm.cmd run test:mobile` | Test scrolling, image loading, and player isolation in a phone-sized Chrome session with a 6× CPU slowdown. |

### Phone performance

The layout automatically reduces artwork sizes and uses tinted surfaces in place of continuous blur on devices reporting limited memory or CPU capacity, and when the browser reports data saving. The catalog loads more titles as you scroll. While the player is open, the site hides the catalog and skips background rendering. Closing playback restores the browsing view.

The mobile test uses a simulated player and the starter catalog. To include current TMDB artwork in the test, run `node --env-file=.env tests/performance.mjs --live-catalog`. The test never streams third-party video. Provider buffering, bitrate and phone decoding performance need a separate check on the actual device.

The test suite uses disposable accounts and leaves screenshots in .work. Only run one main server per port. API tests use temporary ports.

## Production considerations

- Confirm commercial rights for the artwork, metadata, trailers and streaming catalog. The starter data and artwork are for local evaluation. Replace or license them for public use. [TMDB's FAQ](https://developer.themoviedb.org/docs/faq) explains its commercial licensing and attribution. The on-site Credits dialog carries its notice and logo.
- Keep the application on loopback behind a trusted HTTPS reverse proxy. Set PUBLIC_ORIGIN to the exact public HTTPS origin. This enables transport security headers. Only enable TRUST_LOOPBACK_PROXY when a local reverse proxy overwrites forwarding headers and is the sole point of entry. Never serve the workspace directory as static files.
- Keep any old SQLite files private. Do not deploy the data directory. Run dependency updates, load tests and a security review before public launch.
- Each server process has its own TMDB cache and rate limits. The public featured feed also requests 15 minutes of shared Netlify caching and five minutes of browser caching.
- Verify actual provider compatibility, mobile fullscreen, subtitles, content availability and advertising behavior. Review privacy notices and consent needs for your audience. No analytics or third-party advertising network is installed.

## Sources

Starter facts, poster art, backdrops and title treatments came via [Cinemeta](https://v3-cinemeta.strem.io/), [MetaHub](https://images.metahub.space/) and [TMDB](https://www.themoviedb.org/movie/693134-dune-part-two/images/backdrops). Trailer links open YouTube's privacy-enhanced embed. Inter and Manrope are served locally through Fontsource. Icons use Lucide. No film or episode video files are included.
