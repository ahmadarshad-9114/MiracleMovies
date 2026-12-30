import { isIP } from 'node:net'
import serverless from 'serverless-http'
import { createApi } from '../../server/api.mjs'

const { app } = createApi({
  ...process.env,
  PUBLIC_ORIGIN: process.env.URL || process.env.DEPLOY_PRIME_URL || 'https://miraclemovies.netlify.app',
})
app.use((_req, res) => res.status(404).json({ error: 'Unknown endpoint.' }))
app.use((_err, _req, res, _next) => res.status(500).json({ error: 'Unable to complete request.' }))
const respond = serverless(app)

export async function handler(event, context) {
  if (!['GET', 'HEAD'].includes(event.httpMethod)) {
    return { statusCode: 405, headers: { allow: 'GET, HEAD' }, body: 'Method not allowed' }
  }
  // Use the address Netlify supplies for rate limiting, not a client-provided proxy chain.
  const headers = { ...event.headers }
  const ip = headers['x-nf-client-connection-ip']
  delete headers['x-forwarded-for']
  delete headers.forwarded
  return respond({
    ...event,
    headers,
    path: event.path.replace(/^\/\.netlify\/functions\/api(?=\/|$)/, '/api'),
    requestContext: { identity: { sourceIp: isIP(ip) ? ip : '127.0.0.1' } },
  }, context)
}
