"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.slaService = exports.SlaService = void 0;
const database_1 = require("@ccmp/database");
const queues_1 = require("@ccmp/shared/queues");
const logger_1 = require("../../lib/logger");
class SlaService {
    /**
     * Attaches an SLA policy to a case and schedules warning/breach background jobs.
     */
    async attachSlaToCase(caseId, slaPolicyId, createdAt) {
        try {
            const policy = await database_1.prismaWrite.slaPolicy.findUnique({ where: { id: slaPolicyId } });
            if (!policy) {
                logger_1.logger.warn(`SLA Policy ${slaPolicyId} not found for case ${caseId}`);
                return;
            }
            // Calculate absolute due dates
            const resolutionMs = policy.resolutionTimeMinutes * 60 * 1000;
            const warningMs = resolutionMs * policy.warningThresholdPct;
            const dueAt = new Date(createdAt.getTime() + resolutionMs);
            // Update Case with SLA boundaries
            await database_1.prismaWrite.case.update({
                where: { id: caseId },
                data: {
                    slaPolicyId,
                    slaDueAt: dueAt,
                },
            });
            // Schedule background queues
            // Delay = (Target Date - Now)
            const now = Date.now();
            const warningDelay = Math.max(0, (createdAt.getTime() + warningMs) - now);
            const breachDelay = Math.max(0, dueAt.getTime() - now);
            await this.scheduleWarning(caseId, warningDelay);
            await this.scheduleBreach(caseId, breachDelay);
            logger_1.logger.info(`SLA Attached for ${caseId} (due: ${dueAt.toISOString()})`);
        }
        catch (err) {
            logger_1.logger.error({ err }, `Failed to attach SLA for ${caseId}`);
            throw err;
        }
    }
    /**
     * Schedules an SLA warning trigger.
     */
    async scheduleWarning(caseId, delayMs) {
        const jobId = `sla_warning:${caseId}`;
        await queues_1.slaQueue.add('sla_warning', { caseId, type: 'warning' }, {
            jobId,
            delay: delayMs,
            attempts: 3,
            backoff: { type: 'exponential', delay: 1000 }
        });
        logger_1.logger.debug(`Scheduled SLA warning for case ${caseId} in ${Math.round(delayMs / 1000)}s`);
    }
    /**
     * Schedules an SLA breach escalation.
     */
    async scheduleBreach(caseId, delayMs) {
        const jobId = `sla_breach:${caseId}`;
        await queues_1.slaQueue.add('sla_breach', { caseId, type: 'breach' }, {
            jobId,
            delay: delayMs,
            attempts: 3,
            backoff: { type: 'exponential', delay: 1000 }
        });
        logger_1.logger.debug(`Scheduled SLA breach for case ${caseId} in ${Math.round(delayMs / 1000)}s`);
    }
    /**
     * Overrides breach scheduling to a strict date timestamp.
     */
    async scheduleBreachAt(caseId, targetDate) {
        const delayMs = Math.max(0, targetDate.getTime() - Date.now());
        await this.scheduleBreach(caseId, delayMs);
    }
    /**
     * Gracefully revokes all pending queues when a case is addressed/closed early.
     */
    async cancelSlaJobs(caseId) {
        try {
            const warningJob = await queues_1.slaQueue.getJob(`sla_warning:${caseId}`);
            if (warningJob && await warningJob.isActive() === false) {
                await warningJob.remove();
            }
            const breachJob = await queues_1.slaQueue.getJob(`sla_breach:${caseId}`);
            if (breachJob && await breachJob.isActive() === false) {
                await breachJob.remove();
            }
            logger_1.logger.debug(`Cancelled pending SLA jobs for case ${caseId}`);
        }
        catch (err) {
            logger_1.logger.warn({ err }, `Failed to cleanly cancel SLA jobs for ${caseId}`);
        }
    }
}
exports.SlaService = SlaService;
exports.slaService = new SlaService();
