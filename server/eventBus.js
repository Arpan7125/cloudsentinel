import { EventEmitter } from 'events';

/**
 * Named event catalogue — single source of truth for all inter-service events.
 * Every engine, service, and route that emits must use these constants.
 */
export const Events = Object.freeze({
  // Security events (broadcast to WebSocket clients)
  THREAT_DETECTED:    'security:threat:detected',
  THREAT_RESOLVED:    'security:threat:resolved',
  TRUST_SCORE_CHANGE: 'security:zta:score_change',
  ATTESTATION_RESULT: 'security:attestation:result',
  POLICY_VIOLATION:   'security:policy:violation',
  SESSION_REVOKED:    'security:session:revoked',

  // Audit events (consumed by AuditService only)
  AUDIT_ACTION:       'audit:action',
});

class EventBus extends EventEmitter {}

/** A separate bus, so that two containers in one process do not hear each other. */
export function createEventBus() {
  const bus = new EventBus();
  bus.setMaxListeners(30); // engines + WS + email + audit per event type
  return bus;
}

export const eventBus = createEventBus();
