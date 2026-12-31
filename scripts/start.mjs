#!/usr/bin/env node
// npm start — runs the API and serves the built dashboard (dist/) from the same
// origin (SERVE_WEB), so the refresh-token cookie and the /ws event stream work
// without the Vite proxy. Build first with `npm run build`.
//
// The variables are set here, before server.js and its imports are loaded, so
// that Express and the auth cookies (Secure) see production from the start.
process.env.NODE_ENV ||= 'production';
process.env.SERVE_WEB ||= 'true';
await import('../server.js');
