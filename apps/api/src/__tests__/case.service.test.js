"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const case_service_1 = require("../modules/cases/case.service");
const database_1 = require("@ccmp/database");
const errors_1 = require("../lib/errors");
// Mock dependencies
vitest_1.vi.mock('@ccmp/database', () => {
    return {
        prismaWrite: {
            $queryRaw: vitest_1.vi.fn(),
            $transaction: vitest_1.vi.fn(),
            case: { updateMany: vitest_1.vi.fn() },
            caseEvent: { create: vitest_1.vi.fn() }
        },
        prismaRead: {
            slaPolicy: { findUnique: vitest_1.vi.fn() },
            case: { findUnique: vitest_1.vi.fn(), findMany: vitest_1.vi.fn() },
            user: { findUnique: vitest_1.vi.fn() }
        },
        CaseChannel: { PHONE: 'PHONE', EMAIL: 'EMAIL' },
        CasePriority: { LOW: 'LOW', MEDIUM: 'MEDIUM' }
    };
});
// Mock Redis
vitest_1.vi.mock('redis', () => ({
    createClient: vitest_1.vi.fn().mockReturnValue({
        connect: vitest_1.vi.fn().mockResolvedValue(undefined),
        publish: vitest_1.vi.fn().mockResolvedValue(true)
    })
}));
(0, vitest_1.describe)('CaseService', () => {
    let caseService;
    (0, vitest_1.beforeEach)(() => {
        vitest_1.vi.clearAllMocks();
        caseService = new case_service_1.CaseService();
    });
    (0, vitest_1.describe)('generateCaseNumber', () => {
        (0, vitest_1.it)('should create a case with correct case number format', async () => {
            vitest_1.vi.mocked(database_1.prismaWrite.$queryRaw).mockResolvedValue([{ nextval: 42n }]);
            const result = await caseService.generateCaseNumber();
            (0, vitest_1.expect)(result).toBe('CASE-00042');
            (0, vitest_1.expect)(result).toMatch(/^CASE-\d{5}$/);
        });
    });
    (0, vitest_1.describe)('State Machine Transitions - VALID_TRANSITIONS', () => {
        const validTransitions = [
            ['NEW', 'ASSIGNED'],
            ['NEW', 'CLOSED'],
            ['ASSIGNED', 'IN_PROGRESS'],
            ['ASSIGNED', 'WAITING_ON_CUSTOMER'],
            ['ASSIGNED', 'ESCALATED'],
            ['ASSIGNED', 'CLOSED'],
            ['IN_PROGRESS', 'WAITING_ON_CUSTOMER'],
            ['IN_PROGRESS', 'ESCALATED'],
            ['IN_PROGRESS', 'PENDING_CLOSURE'],
            ['IN_PROGRESS', 'RESOLVED'],
            ['WAITING_ON_CUSTOMER', 'IN_PROGRESS'],
            ['WAITING_ON_CUSTOMER', 'ESCALATED'],
            ['WAITING_ON_CUSTOMER', 'RESOLVED'],
            ['ESCALATED', 'IN_PROGRESS'],
            ['ESCALATED', 'RESOLVED'],
            ['ESCALATED', 'CLOSED'],
            ['PENDING_CLOSURE', 'RESOLVED'],
            ['PENDING_CLOSURE', 'CLOSED'],
            ['RESOLVED', 'CLOSED']
        ];
        vitest_1.it.each(validTransitions)('should transition %s → %s successfully', async (fromStatus, toStatus) => {
            vitest_1.vi.mocked(database_1.prismaRead.case.findUnique).mockResolvedValue({ id: 'case-1', status: fromStatus });
            vitest_1.vi.mocked(database_1.prismaWrite.case.updateMany).mockResolvedValue({ count: 1 });
            await caseService.transitionStatus('case-1', toStatus, 'actor-1', 1);
            (0, vitest_1.expect)(database_1.prismaWrite.case.updateMany).toHaveBeenCalledWith({
                where: { id: 'case-1', version: 1 },
                data: { status: toStatus, version: { increment: 1 } }
            });
        });
        (0, vitest_1.it)('should throw BadRequestError for NEW → CLOSED transition via invalid state (like NEW to RESOLVED directly)', async () => {
            vitest_1.vi.mocked(database_1.prismaRead.case.findUnique).mockResolvedValue({ id: 'case-1', status: 'NEW' });
            await (0, vitest_1.expect)(caseService.transitionStatus('case-1', 'RESOLVED', 'actor-1', 1))
                .rejects.toThrow(errors_1.BadRequestError);
            await (0, vitest_1.expect)(caseService.transitionStatus('case-1', 'RESOLVED', 'actor-1', 1))
                .rejects.toThrow(/Invalid transition: Cannot move from NEW to RESOLVED/);
        });
    });
    (0, vitest_1.describe)('Optimistic Locking', () => {
        (0, vitest_1.it)('should throw ConflictError on stale version', async () => {
            vitest_1.vi.mocked(database_1.prismaRead.case.findUnique).mockResolvedValue({ id: 'case-1', status: 'NEW' });
            // Simulate 0 records updated due to mismatching version
            vitest_1.vi.mocked(database_1.prismaWrite.case.updateMany).mockResolvedValue({ count: 0 });
            await (0, vitest_1.expect)(caseService.transitionStatus('case-1', 'ASSIGNED', 'actor-1', 1))
                .rejects.toThrow(errors_1.ConflictError);
            await (0, vitest_1.expect)(caseService.transitionStatus('case-1', 'ASSIGNED', 'actor-1', 1))
                .rejects.toThrow(/modified by another user/);
        });
    });
    (0, vitest_1.describe)('RBAC for listCases', () => {
        (0, vitest_1.it)('AGENT role only sees own cases in listCases', async () => {
            vitest_1.vi.mocked(database_1.prismaRead.case.findMany).mockResolvedValue([]);
            const user = { id: 'agent-1', role: 'AGENT', email: 'agent@ccmp.com', sessionId: 's-1' };
            await caseService.listCases(user, { limit: 10 });
            (0, vitest_1.expect)(database_1.prismaRead.case.findMany).toHaveBeenCalledWith(vitest_1.expect.objectContaining({
                where: { assignedToId: 'agent-1' }
            }));
        });
    });
});
