# Capitalist SecureChat UI

Static Next.js client for the legacy `chat.capitalist.net` protocol.

## Run

```bash
npm install
npm run dev
```

Production build:

```bash
npm run lint
npm run build
```

## Environment

```env
NEXT_PUBLIC_CHAT_API_ORIGIN=
CHAT_DEV_PROXY_TARGET=https://chat.capitalist.net
```

By default the browser client posts to same-origin:

```text
/room
```

During `next dev`, `/room` is proxied to `CHAT_DEV_PROXY_TARGET`, which defaults to `https://chat.capitalist.net`. This avoids browser CORS during local testing.

For a static production export, set `NEXT_PUBLIC_CHAT_API_ORIGIN` if the deployed origin does not provide its own `/room` proxy.

## Stack

- Next.js 16.2.6, App Router, static export.
- React 19.2.6.
- Tailwind CSS 4.3.0.
- HeroUI 3.0.5.
- next-themes 0.4.6.
- Framer Motion 12.39.0.
- lucide-react 1.16.0.
- node-forge 1.4.0 for backend-compatible legacy RSA.

The crypto implementation follows the observed backend protocol; it intentionally does not modernize the algorithm while the backend remains unchanged.
