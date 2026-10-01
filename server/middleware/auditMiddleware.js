/**
 * Attaches audit context to every authenticated request.
 * Services read req.audit instead of extracting ip/user themselves.
 */
export function auditContext(req, res, next) {
  // This runs app-wide, before the per-router requireAuth sets req.user, so the
  // actor must be read when a service uses it rather than now. Capturing it
  // here recorded every action as "anonymous".
  req.audit = {
    get actor() { return req.user?.username ?? 'anonymous'; },
    ipAddress: req.ip || req.socket?.remoteAddress || 'unknown',
    requestId: req.id,
  };
  next();
}
