import { randomBytes } from 'crypto';
import { NotFoundError } from '../middleware/errorHandler.js';

export class PqcService {
  constructor(pqcRepo, pqcEngine, auditService) {
    this.repo = pqcRepo;
    this.engine = pqcEngine;
    this.audit = auditService;
  }

  /**
   * Algorithms this build can actually execute, as reported by the engine.
   * Previously this returned a table of hand-written inventory rows describing
   * algorithms nothing in the codebase implemented.
   */
  getAlgorithms() {
    return this.engine.getAlgorithms();
  }

  /** Services the operator has registered for migration tracking. Empty until they add some. */
  getInventory() {
    return this.repo.findInventory();
  }

  /** Registers a service for migration tracking, with operator-entered values. */
  registerService(fields, auditCtx) {
    const service = this.repo.createService({ id: randomBytes(8).toString('hex'), ...fields });
    this.audit.log({
      ...auditCtx,
      action: 'PQC_SERVICE_REGISTERED',
      targetType: 'pqc',
      targetId: service.id,
      meta: { name: service.name, algorithm: service.shortName, progress: service.migrationProgress },
    });
    return service;
  }

  /** Records migration progress the operator reports for a registered service. */
  updateService(id, fields, auditCtx) {
    const before = this.repo.findServiceById(id);
    if (!before) throw new NotFoundError(`PQC service ${id} not found`);
    const service = this.repo.updateService(id, fields);
    this.audit.log({
      ...auditCtx,
      action: 'PQC_SERVICE_UPDATED',
      targetType: 'pqc',
      targetId: id,
      meta: {
        name: service.name,
        progress: { from: before.migrationProgress, to: service.migrationProgress },
        deploymentStatus: { from: before.deploymentStatus, to: service.deploymentStatus },
      },
    });
    return service;
  }

  getMigrationTasks() {
    return this.repo.findMigrationTasks();
  }

  /**
   * Runs real ML-KEM-768 and ML-DSA-65 operations and returns the measurements.
   */
  runHandshake(message, auditCtx) {
    const result = this.engine.runHandshake(message);

    this.audit.log({
      ...auditCtx,
      action: 'PQC_HANDSHAKE_EXECUTED',
      targetType: 'pqc',
      targetId: 'ml-kem-768+ml-dsa-65',
      outcome: result.ok ? 'SUCCESS' : 'FAILURE',
      meta: {
        kemSecretsMatch: result.kem.secretsMatch,
        signatureValid: result.signature.signatureValid,
        tamperedRejected: result.signature.tamperedRejected,
        totalMs: result.kem.timingsMs.total + result.signature.timingsMs.total,
      },
    });

    return result;
  }

  /**
   * Harvest-now-decrypt-later exposure for a registered service:
   * R = (data sensitivity x retention years) / years until a cryptographically
   * relevant quantum computer is assumed to exist. All three inputs are values
   * the operator entered for that service; this is arithmetic over their data,
   * not a platform estimate.
   */
  computeRisk(serviceId) {
    const service = this.repo.findServiceById(serviceId);
    if (!service) throw new Error(`Service ${serviceId} not found`);

    const risk = (service.dataSensitivity * service.retentionYears) / service.quantumTimeline;
    return Math.round(risk * 10) / 10;
  }
}
