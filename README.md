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
NEXT_PUBLIC_CHAT_API_ORIGIN=https://chat.capitalist.net
```

The browser client posts directly to:

```text
${NEXT_PUBLIC_CHAT_API_ORIGIN}/room
```

Localhost requests to the production origin are currently blocked by browser CORS. The direct browser client needs either an allowed deployment origin or CORS enabled for the chosen backend origin.

## Stack

- Next.js 16.2.6, App Router, static export.
- React 19.2.6.
- Tailwind CSS 4.3.0.
- Framer Motion 12.39.0.
- lucide-react 1.16.0.
- node-forge 1.4.0 for backend-compatible legacy RSA.

The crypto implementation follows the observed backend protocol; it intentionally does not modernize the algorithm while the backend remains unchanged.
