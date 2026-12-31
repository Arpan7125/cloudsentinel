import { randomBytes } from 'crypto';
import { ipKeyGenerator } from 'express-rate-limit';
import { createMemoryDb } from '../db.js';
import { createEventBus } from '../eventBus.js';
import { createContainer } from '../container.js';
import { createApp } from '../app.js';
import { logger } from '../middleware/logger.js';
import { seedDemo } from './seed.js';

const MINUTE = 60 * 1000;

export const DEMO_LIMITS = Object.freeze({
  maxSandboxes: 40,
  maxPerAddress: 5,
  idleMs: 30 * MINUTE,
  maxAgeMs: 2 * 60 * MINUTE,
  // Only a copy nobody has touched for this long is replaced by a new one.
  replaceableAfterMs: 2 * MINUTE,
});

/** Alerts go nowhere in the demo: a visitor must not be able to email anyone. */
const noEmail = {
  getAdminEmail: () => '',
  setAdminEmail() {},
  async sendThreatAlert() {},
};

/** One IPv6 customer holds a whole block of addresses, so those count as one. */
const networkOf = (ip) => (ip ? ipKeyGenerator(ip) : 'unknown');

export class DemoFullError extends Error {
  constructor(message = 'The demo is busy right now. Try again in a few minutes.') { super(message); this.name = 'DemoFullError'; }
}

/**
 * One private copy of the application per demo visitor.
 *
 * A shared demo account would show every visitor the others' IP addresses (on
 * the Sessions page and in the audit log) and let them sign each other out. So
 * each visitor gets their own in-memory database, event bus and engines, filled
 * with sample data, looked up by the session id in their token, and discarded
 * once idle. Nothing is written to disk.
 */
export class DemoSandboxes {
  /** @param limits overrides for DEMO_LIMITS (tests use small ones) */
  constructor({ limits = {}, trustProxy } = {}) {
    this.limits = { ...DEMO_LIMITS, ...limits };
    this.trustProxy = trustProxy;
    this.bySession = new Map();
    this.pending = 0;
    /** Called with a container that is about to be discarded. */
    this.onDispose = () => {};
  }

  startSweeping() {
    this.timer = setInterval(() => this.sweep(), MINUTE);
    this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
    for (const sid of [...this.bySession.keys()]) this.dispose(sid);
  }

  /** Creates a seeded copy with one signed-in user, and returns it. */
  async create(ipAddress) {
    this.sweep();
    this.#makeRoom(ipAddress);
    this.pending += 1;
    try {
      const db = await createMemoryDb();
      const container = await createContainer({ db, eventBus: createEventBus(), emailService: noEmail });
      seedDemo(container);

      const user = { id: randomBytes(8).toString('hex'), username: 'demo', email: 'demo@example.com', role: 'Admin' };
      // "!" is not a bcrypt hash, so no password matches it.
      db.run('INSERT INTO users (id, username, email, password_hash, role) VALUES (?,?,?,?,?)',
        [user.id, user.username, user.email, '!', user.role]);
      const session = container.services.sessions.startFromLogin(user, ipAddress);

      // One real pass of the scorer, with the visitor's own session included, so
      // its page is not empty for the first minute.
      container.engines.anomaly.tick();
      container.engines.zta.start();
      container.engines.anomaly.start();

      const now = Date.now();
      const sandbox = {
        sid: session.id,
        container,
        user,
        network: networkOf(ipAddress),
        createdAt: now,
        lastUsedAt: now,
        writes: 0,
        refreshes: 0,
        eventsSent: 0,
        app: createApp(container, {
          sessionValidator: (sid) => this.isActive(sid),
          ...(this.trustProxy === undefined ? {} : { trustProxy: this.trustProxy }),
        }),
      };
      this.bySession.set(session.id, sandbox);
      logger.info(`[Demo] Copy started (${this.bySession.size} open)`);
      return sandbox;
    } finally {
      this.pending -= 1;
    }
  }

  get(sid) {
    return this.bySession.get(sid) ?? null;
  }

  /** Whether a session exists in its copy and has not been revoked or expired. */
  isActive(sid) {
    const sandbox = this.get(sid);
    return Boolean(sandbox) && !this.#expired(sandbox) && sandbox.container.services.sessions.isActive(sid);
  }

  dispose(sid) {
    const sandbox = this.bySession.get(sid);
    if (!sandbox) return;
    this.bySession.delete(sid);
    const { container } = sandbox;
    this.onDispose(container);
    container.engines.zta.stop();
    container.engines.anomaly.stop();
    container.eventBus.removeAllListeners();
    container.db.close();
    logger.info(`[Demo] Copy discarded (${this.bySession.size} open)`);
  }

  /** Discards copies that are idle, too old, or whose visitor has signed out. */
  sweep() {
    for (const sid of [...this.bySession.keys()]) {
      if (!this.isActive(sid)) this.dispose(sid);
    }
  }

  #expired(sandbox, now = Date.now()) {
    return now - sandbox.lastUsedAt > this.limits.idleMs || now - sandbox.createdAt > this.limits.maxAgeMs;
  }

  #makeRoom(ipAddress) {
    const oldestFirst = [...this.bySession.values()].sort((a, b) => a.lastUsedAt - b.lastUsedAt);
    const isIdle = (s) => Date.now() - s.lastUsedAt > this.limits.replaceableAfterMs;

    // One address replaces its own idle copies, never one in use: several
    // people can share an address.
    const own = oldestFirst.filter((s) => s.network === networkOf(ipAddress));
    if (own.length >= this.limits.maxPerAddress) {
      if (!isIdle(own[0])) {
        throw new DemoFullError('Too many demo copies are open from your network. Try again in a few minutes.');
      }
      this.dispose(own[0].sid);
      return;
    }

    if (this.bySession.size + this.pending < this.limits.maxSandboxes) return;
    const idle = oldestFirst.find(isIdle);
    if (!idle) throw new DemoFullError();
    this.dispose(idle.sid);
  }
}
