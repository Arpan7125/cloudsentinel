import { Events } from '../eventBus.js';

export class AuditService {
  constructor(auditRepo, eventBus) {
    this.repo = auditRepo;
    this.eventBus = eventBus;
  }

  log({ actor, action, targetType, targetId, outcome = 'SUCCESS', ipAddress, requestId, meta = {} }) {
    const logData = {
      actor,
      action,
      targetType,
      targetId,
      outcome,
      ipAddress,
      requestId,
      meta: typeof meta === 'string' ? meta : JSON.stringify(meta),
    };
    this.repo.insert(logData);

    // Emit audit logging onto the event bus in case anyone needs real-time monitoring
    if (this.eventBus) {
      this.eventBus.emit(Events.AUDIT_ACTION, { ...logData, timestamp: new Date().toISOString() });
    }
  }

  findAll(filters) {
    const items = this.repo.findAll(filters);
    const total = this.repo.count(filters);
    return { items, total };
  }
}
