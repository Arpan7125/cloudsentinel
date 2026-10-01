import { randomBytes } from 'crypto';
import { NotFoundError } from '../middleware/errorHandler.js';

export class WorkloadService {
  constructor(workloadRepo, eventBus, auditService, attestationEngine) {
    this.repo = workloadRepo;
    this.eventBus = eventBus;
    this.audit = auditService;
    this.attestationEngine = attestationEngine;
  }

  findAll() {
    return this.repo.findAll();
  }

  findById(id) {
    const workload = this.repo.findById(id);
    if (!workload) throw new NotFoundError(`Workload with ID ${id} not found`);
    return workload;
  }

  /** Adds a workload to the inventory, unattested. */
  register(fields, auditCtx) {
    const workload = this.repo.create({ id: randomBytes(8).toString('hex'), ...fields });
    this.audit.log({
      ...auditCtx,
      action: 'WORKLOAD_REGISTERED',
      targetType: 'workload',
      targetId: workload.id,
      meta: { name: workload.name, type: workload.type, provider: workload.provider },
    });
    return workload;
  }

  /** Whether remote attestation can run at all in this deployment. */
  getAttestationStatus() {
    return this.attestationEngine.getStatus();
  }

  /**
   * Requests remote attestation for a workload.
   *
   * Returns the engine's real answer. With no provider connected that answer is
   * `verified: false, status: 'unavailable'` — the previous implementation
   * returned a pass/fail decided by `Math.random() < 0.95` along with a
   * fabricated health score.
   */
  async refreshAttestation(id, auditCtx) {
    const workload = this.findById(id);
    const result = await this.attestationEngine.verifyWorkload(id);

    this.audit.log({
      ...auditCtx,
      action: 'ATTESTATION_REQUESTED',
      targetType: 'workload',
      targetId: id,
      outcome: result.verified ? 'SUCCESS' : 'FAILURE',
      meta: { workloadName: workload.name, status: result.status, reason: result.reason },
    });

    return result;
  }
}
