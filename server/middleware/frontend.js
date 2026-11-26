import express from 'express';
import fs from 'fs';
import path from 'path';

/**
 * Serves the built dashboard (Vite's dist/) in production, so the browser
 * loads the app and calls /api and /ws on one origin.
 *
 * Hashed files under /assets never change, so they are cached for a year;
 * index.html is never cached, so a new deploy is picked up on the next load.
 * Any other GET that is not an API call returns index.html and lets the
 * client-side router handle the path (/login, /account, ...).
 */
export function frontendMiddleware(distDir) {
  const indexFile = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexFile)) {
    throw new Error(`No built dashboard at ${indexFile}. Run "npm run build" first.`);
  }

  const router = express.Router();
  router.use('/assets', express.static(path.join(distDir, 'assets'), {
    immutable: true,
    maxAge: '1y',
    fallthrough: false,
  }));
  router.use(express.static(distDir, {
    index: false,
    setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache'),
  }));
  router.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path === '/api' || req.path.startsWith('/api/') || req.path === '/ws') return next();
    res.setHeader('Cache-Control', 'no-cache');
    // Relative to `root`: with an absolute path, send() applies its dotfile
    // rule to every segment and 404s when the install folder has a dot in it.
    res.sendFile('index.html', { root: distDir }, (err) => err && next(err));
  });
  return router;
}
