import { Events } from '../eventBus.js';
import { NotFoundError } from '../middleware/errorHandler.js';

export class ThreatService {
  constructor(threatRepo, eventBus, auditService) {
    this.repo = threatRepo;
    this.eventBus = eventBus;
    this.audit = auditService;
  }

  findAll(filters) {
    return this.repo.findAll(filters);
  }

  findById(id) {
    const threat = this.repo.findById(id);
    if (!threat) throw new NotFoundError(`Threat with ID ${id} not found`);
    return threat;
  }

  create(threatData, auditCtx) {
    const threat = this.repo.insert(threatData);
    this.eventBus.emit(Events.THREAT_DETECTED, { threat });
    
    this.audit.log({
      ...auditCtx,
      action: 'THREAT_DETECTED',
      targetType: 'threat',
      targetId: threat.id,
      meta: { severity: threat.severity, title: threat.title }
    });

    return threat;
  }

  updateStatus(id, status, auditCtx) {
    const threat = this.findById(id);
    const updated = this.repo.updateStatus(id, status);

    this.eventBus.emit(Events.THREAT_RESOLVED, { threat: updated });

    this.audit.log({
      ...auditCtx,
      action: status === 'resolved' ? 'THREAT_RESOLVED' : 'THREAT_STATUS_UPDATED',
      targetType: 'threat',
      targetId: id,
      meta: { oldStatus: threat.status, newStatus: status }
    });

    return updated;
  }

  getTimeline(days) {
    return this.repo.getTimeline(days);
  }
}
