import { createHash, createPublicKey, randomBytes, verify as verifySignature } from 'crypto';

/**
 * "Sign in with Google" via OpenID Connect (authorization-code flow with PKCE).
 *
 * A Google account never creates a CloudSentinel account. It can only be
 * linked, by a signed-in user from the Account page, to the account they are
 * already signed in to. After that, signing in with that Google account opens
 * a session for the linked user. The Google subject id ("sub") is what is
 * matched, never the email address, since an address can be reassigned.
 *
 * Configured by GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI.
 * Without the first two the feature reports itself as not configured.
 */
const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const JWKS_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const DEFAULT_REDIRECT = 'http://localhost:5173/api/v1/auth/google/callback';
const JWKS_TTL_MS = 60 * 60 * 1000;
const CLOCK_SKEW_S = 60;

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export class GoogleAuthError extends Error {
  constructor(message, reason) {
    super(message);
    this.name = 'GoogleAuthError';
    this.reason = reason;
  }
}

export class GoogleAuthService {
  constructor(db, auditService, { fetchImpl } = {}) {
    this.db = db;
    this.audit = auditService;
    // Injected in tests; the global fetch otherwise. Read lazily so a test can
    // replace globalThis.fetch after construction.
    this.fetchImpl = fetchImpl;
    this.jwks = null;
    this.jwksFetchedAt = 0;
  }

  get fetch() {
    return this.fetchImpl ?? globalThis.fetch;
  }

  config() {
    return {
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      redirectUri: process.env.GOOGLE_REDIRECT_URI || DEFAULT_REDIRECT,
    };
  }

  isConfigured() {
    const { clientId, clientSecret } = this.config();
    return Boolean(clientId && clientSecret);
  }

  /**
   * Starts a sign-in or link. Returns the Google URL to send the browser to and
   * the values the callback must see again (kept in a signed, httpOnly cookie
   * by the route): state against CSRF, the PKCE verifier, and the nonce.
   */
  begin() {
    const { clientId, redirectUri } = this.config();
    const state = b64url(randomBytes(24));
    const nonce = b64url(randomBytes(24));
    const verifier = b64url(randomBytes(32));
    const challenge = b64url(createHash('sha256').update(verifier).digest());

    const url = new URL(AUTH_ENDPOINT);
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email',
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();

    return { url: url.toString(), state, nonce, verifier };
  }

  /**
   * Exchanges the authorization code and returns the verified identity
   * ({ sub, email }). Throws GoogleAuthError on anything unexpected.
   */
  async complete(code, { verifier, nonce }) {
    const { clientId, clientSecret, redirectUri } = this.config();
    const res = await this.fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }).toString(),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.id_token) {
      throw new GoogleAuthError(`Google rejected the sign-in (${body.error || res.status})`, 'token_exchange');
    }
    const claims = await this.verifyIdToken(body.id_token, nonce);
    return { sub: claims.sub, email: claims.email };
  }

  /** Checks the ID token's RS256 signature against Google's keys, then its claims. */
  async verifyIdToken(idToken, expectedNonce) {
    const parts = idToken.split('.');
    if (parts.length !== 3) throw new GoogleAuthError('Malformed ID token', 'id_token');
    const [h, p, s] = parts;
    let header;
    let claims;
    try {
      header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8'));
      claims = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
    } catch {
      throw new GoogleAuthError('Malformed ID token', 'id_token');
    }
    if (header.alg !== 'RS256') throw new GoogleAuthError('Unexpected ID token algorithm', 'id_token');

    const jwk = await this.signingKey(header.kid);
    const key = createPublicKey({ key: jwk, format: 'jwk' });
    const ok = verifySignature('RSA-SHA256', Buffer.from(`${h}.${p}`), key, Buffer.from(s, 'base64url'));
    if (!ok) throw new GoogleAuthError('ID token signature is not valid', 'id_token');

    const now = Math.floor(Date.now() / 1000);
    const { clientId } = this.config();
    if (!ISSUERS.includes(claims.iss)) throw new GoogleAuthError('ID token issuer is not Google', 'id_token');
    if (claims.aud !== clientId) throw new GoogleAuthError('ID token was issued for another app', 'id_token');
    if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_S < now) {
      throw new GoogleAuthError('ID token has expired', 'id_token');
    }
    if (claims.nonce !== expectedNonce) throw new GoogleAuthError('ID token nonce does not match', 'id_token');
    if (!claims.sub) throw new GoogleAuthError('ID token has no subject', 'id_token');
    if (claims.email_verified !== true) {
      throw new GoogleAuthError('This Google account\'s email address is not verified', 'email_unverified');
    }
    return claims;
  }

  async signingKey(kid) {
    const stale = !this.jwks || Date.now() - this.jwksFetchedAt > JWKS_TTL_MS;
    let key = !stale && this.jwks.find((k) => k.kid === kid);
    if (!key) {
      // Unknown kid may mean Google rotated keys since the last fetch.
      const res = await this.fetch(JWKS_ENDPOINT);
      if (!res.ok) throw new GoogleAuthError('Could not fetch Google signing keys', 'jwks');
      this.jwks = (await res.json()).keys || [];
      this.jwksFetchedAt = Date.now();
      key = this.jwks.find((k) => k.kid === kid);
    }
    if (!key) throw new GoogleAuthError('ID token was signed with an unknown key', 'id_token');
    return key;
  }

  // ---- Account linking ----

  findUserBySub(sub) {
    return this.db.prepare('SELECT * FROM users WHERE google_sub=?').get(sub);
  }

  status(userId) {
    const row = this.db.prepare('SELECT google_sub, google_email FROM users WHERE id=?').get(userId);
    return {
      configured: this.isConfigured(),
      linked: Boolean(row?.google_sub),
      email: row?.google_email || null,
    };
  }

  /**
   * Links a Google identity to a user. Refuses when that Google account is
   * already linked to a different user, so one Google login can never open two
   * accounts.
   */
  link(userId, { sub, email }, auditCtx) {
    const owner = this.findUserBySub(sub);
    if (owner && owner.id !== userId) {
      this.audit.log({ ...auditCtx, action: 'GOOGLE_LINK', outcome: 'FAILURE', targetType: 'user', targetId: userId, meta: { reason: 'Linked to another account' } });
      throw new GoogleAuthError('That Google account is already linked to another CloudSentinel user', 'already_linked');
    }
    this.db.prepare('UPDATE users SET google_sub=?, google_email=? WHERE id=?').run(sub, email || null, userId);
    this.audit.log({ ...auditCtx, action: 'GOOGLE_LINK', targetType: 'user', targetId: userId, meta: { googleEmail: email } });
  }

  unlink(userId, auditCtx) {
    this.db.prepare('UPDATE users SET google_sub=NULL, google_email=NULL WHERE id=?').run(userId);
    this.audit.log({ ...auditCtx, action: 'GOOGLE_UNLINK', targetType: 'user', targetId: userId });
  }
}
