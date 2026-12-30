import { createApp } from './app.mjs'

const dev = process.argv.includes('--dev')
const { app, close } = await createApp(process.env, { dev })
const port = Number(process.env.PORT || 3000)
const server = app.listen(port, '127.0.0.1', () => {
  console.log('MiracleMovies running on http://localhost:' + port)
})
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(close))
