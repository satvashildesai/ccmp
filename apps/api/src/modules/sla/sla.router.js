"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.slaRouter = void 0;
const express_1 = require("express");
const database_1 = require("@ccmp/database");
const auth_1 = require("../../middleware/auth");
const database_2 = require("@ccmp/database");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
/**
 * Validates SLA Status parsing dynamically without caching
 */
function determineSlaStatus(now, dueAt, breachedAt, status) {
    if (!dueAt || status === database_1.CaseStatus.RESOLVED || status === database_1.CaseStatus.CLOSED) {
        return { status: 'OK', pctRemaining: 100 };
    }
    if (breachedAt || status === database_1.CaseStatus.ESCALATED) {
        return { status: 'BREACHED', pctRemaining: 0 };
    }
    const dueTime = dueAt.getTime();
    const timeRemaining = Math.max(0, dueTime - now);
    if (timeRemaining === 0) {
        return { status: 'BREACHED', pctRemaining: 0 };
    }
    // Very simplified approximation for heatmap percentage calculations (assumes fixed 24h baseline without policy if not mapped, mapped strictly below via logic)
    const pctRemaining = Math.min(100, (timeRemaining / (24 * 60 * 60 * 1000)) * 100);
    // Consider warning at lower bounds 
    if (pctRemaining <= 20) {
        return { status: 'WARNING', pctRemaining };
    }
    return { status: 'OK', pctRemaining };
}
router.get('/heatmap', (0, auth_1.requireRole)([database_2.UserRole.SUPERVISOR, database_2.UserRole.OPERATIONS_MANAGER, database_2.UserRole.ADMIN]), async (req, res) => {
    const cases = await database_1.prismaWrite.case.findMany({
        where: {
            status: { notIn: [database_1.CaseStatus.RESOLVED, database_1.CaseStatus.CLOSED] },
            slaPolicyId: { not: null }
        },
        include: {
            slaPolicy: true
        }
    });
    const now = Date.now();
    const heatmap = cases.map(c => {
        // Precise calculations using actual policy spans
        const policyDurationMs = c.slaPolicy.resolutionTimeMinutes * 60 * 1000;
        const dueTime = c.slaDueAt.getTime();
        let slaStatus = 'OK';
        let pctRemaining = 0;
        if (c.slaBreachedAt || c.status === database_1.CaseStatus.ESCALATED || dueTime <= now) {
            slaStatus = 'BREACHED';
            pctRemaining = 0;
        }
        else {
            const remainingMs = dueTime - now;
            pctRemaining = Math.max(0, Math.min(100, (remainingMs / policyDurationMs) * 100));
            // Warning threshold
            const warningRemainingPct = (1 - c.slaPolicy.warningThresholdPct) * 100;
            if (pctRemaining <= warningRemainingPct) {
                slaStatus = 'WARNING';
            }
        }
        return {
            caseId: c.id,
            caseNumber: c.caseNumber,
            status: c.status,
            priority: c.priority,
            slaStatus,
            pctRemaining: parseFloat(pctRemaining.toFixed(2)),
            dueAt: c.slaDueAt
        };
    });
    res.json({ data: heatmap });
});
exports.slaRouter = router;
