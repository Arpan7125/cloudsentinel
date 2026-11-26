#!/usr/bin/env node
// npm start — runs the API and serves the built dashboard (dist/) from the same
// origin, so the refresh-token cookie and the /ws event stream work without
// the Vite proxy. Build first with `npm run build`.
//
// NODE_ENV is set here, before server.js and its imports are loaded, so that
// Express and the auth cookies (Secure) see production from the start.
process.env.NODE_ENV ||= 'production';
await import('../server.js');
