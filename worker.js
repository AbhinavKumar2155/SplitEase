// Freebuff Sites entry worker: serves the built React app from static assets.
// The Express + MongoDB API is a separate Node process and is not hosted here.
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) {
      return Response.json(
        { error: 'API is not available on this static site. Start the Express + MongoDB server locally or host it separately.' },
        { status: 503 }
      )
    }
    return env.ASSETS.fetch(request)
  }
}
