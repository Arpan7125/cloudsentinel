import express from 'express';
import helmet from 'helmet';
import path from 'path';
import { fileURLToPath } from 'url';
import { ApiResponse } from './middleware/responseEnvelope.js';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

/**
 * Serves the built dashboard and the API from one address (SERVE_WEB=true).
 * Run `npm run build` first. In development Vite serves the pages instead.
 */
export function withWeb(apiApp, { dist = DIST } = {}) {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    if (!/^\/api(\/|$)/i.test(req.path)) return next();
    apiApp(req, res, (err) => {
      if (err) return next(err);
      res.status(404).json(ApiResponse.error('No such endpoint', 'ERR_NOT_FOUND', 404));
    });
  });

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // Charts and animations set inline style attributes.
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  }));

  // Built files carry a hash in their name, so they can be cached for good.
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', index: false }));
  app.use('/assets', (req, res) => res.status(404).type('text').send('Not found'));
  app.use(express.static(dist, { index: false }));

  // Every other address is a page of the single-page app.
  app.get('/{*page}', (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.sendFile('index.html', { root: dist });
  });
  return app;
}
