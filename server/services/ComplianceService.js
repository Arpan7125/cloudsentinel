import { randomBytes } from 'crypto';
import { NotFoundError } from '../middleware/errorHandler.js';

export class ComplianceService {
  constructor(complianceRepo, auditService) {
    this.repo = complianceRepo;
    this.audit = auditService;
  }

  findControls(filters) {
    return this.repo.findControls(filters);
  }

  findSummaries() {
    return this.repo.findSummaries();
  }

  /** Records an assessment of one control, as entered by the assessor. */
  createControl(fields, auditCtx) {
    const control = this.repo.create({ id: randomBytes(8).toString('hex'), ...fields });
    this.audit.log({
      ...auditCtx,
      action: 'COMPLIANCE_CONTROL_RECORDED',
      targetType: 'compliance',
      targetId: control.id,
      meta: { framework: control.framework, controlId: control.controlId, status: control.status, score: control.score },
    });
    return control;
  }

  updateControl(id, updateData, auditCtx) {
    const control = this.repo.findControlById(id);
    if (!control) throw new NotFoundError(`Compliance control ${id} not found`);

    this.repo.updateControlStatus(id, updateData);

    this.audit.log({
      ...auditCtx,
      action: 'COMPLIANCE_UPDATED',
      targetType: 'compliance',
      targetId: id,
      meta: {
        controlId: control.controlId,
        oldStatus: control.status,
        newStatus: updateData.status,
        newScore: updateData.score
      }
    });

    return this.repo.findControlById(id);
  }
}
