// Vercel serverless proxy for all /api/* routes (see vercel.json rewrite).
// Forwards API calls to the Freebuff-hosted serverless API (D1-backed), because
// Vercel cannot reach the local Express + MongoDB server.

export const config = {
  api: { bodyParser: false }
}

const API_ORIGIN = 'https://splitease-m14yuv.freebuff.site'

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined
}

export default async function handler(req, res) {
  try {
    const headers = {}
    if (req.headers.authorization) headers.Authorization = req.headers.authorization
    if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type']
    if (req.headers.accept) headers.Accept = req.headers.accept

    const method = (req.method || 'GET').toUpperCase()
    const body = method === 'GET' || method === 'HEAD' ? undefined : await readBody(req)

    // Vercel preserves the original URL (path + query) on rewrites.
    const upstream = await fetch(`${API_ORIGIN}${req.url}`, {
      method,
      headers,
      body
    })

    res.statusCode = upstream.status
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json')
    const payload = Buffer.from(await upstream.arrayBuffer())
    res.end(payload)
  } catch (err) {
    console.error('API proxy error:', err)
    res.statusCode = 502
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: 'API is temporarily unavailable' }))
  }
}
