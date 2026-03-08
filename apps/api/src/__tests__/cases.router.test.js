"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const supertest_1 = __importDefault(require("supertest"));
const app_1 = require("../app");
const case_service_1 = require("../modules/cases/case.service");
const auth_1 = require("../middleware/auth");
const errors_1 = require("../lib/errors");
// Setup Express App
const app = (0, app_1.buildApp)();
// Mock Auth Middleware
vitest_1.vi.mock('../middleware/auth', () => ({
    authenticate: vitest_1.vi.fn((req, res, next) => {
        // We will control authentication status by modifying the spy mock later
        next();
    }),
    requireRole: vitest_1.vi.fn(() => (req, res, next) => next())
}));
// Mock CaseService entirely to isolate the router, zod, and controllers.
vitest_1.vi.mock('../modules/cases/case.service');
(0, vitest_1.describe)('Cases Router Integration', () => {
    (0, vitest_1.beforeEach)(() => {
        vitest_1.vi.clearAllMocks();
    });
    (0, vitest_1.describe)('POST /api/v1/cases', () => {
        (0, vitest_1.it)('should return 401 without auth', async () => {
            // Setup mock to simulate missing token
            vitest_1.vi.mocked(auth_1.authenticate).mockImplementationOnce((req, res) => {
                res.status(401).json({ error: 'Unauthorized', message: 'Missing Bearer token' });
            });
            const response = await (0, supertest_1.default)(app)
                .post('/api/v1/cases')
                .send({ subject: 'Test' });
            (0, vitest_1.expect)(response.status).toBe(401);
            (0, vitest_1.expect)(response.body).toHaveProperty('error', 'Unauthorized');
        });
        (0, vitest_1.it)('should create case with valid AGENT token + valid body → 201', async () => {
            vitest_1.vi.mocked(auth_1.authenticate).mockImplementationOnce((req, res, next) => {
                req.user = { id: 'agent-1', role: 'AGENT' };
                next();
            });
            vitest_1.vi.mocked(case_service_1.CaseService.prototype.createCase).mockResolvedValueOnce({
                id: 'cuid-1',
                caseNumber: 'CASE-00001',
                subject: 'Test Case',
                channel: 'EMAIL',
                priority: 'MEDIUM'
            });
            const response = await (0, supertest_1.default)(app)
                .post('/api/v1/cases')
                .send({ subject: 'Test Case', channel: 'EMAIL', priority: 'MEDIUM' });
            (0, vitest_1.expect)(response.status).toBe(201);
            (0, vitest_1.expect)(response.body.caseNumber).toMatch(/^CASE-\d{5}$/);
        });
        (0, vitest_1.it)('should return 400 with fields.subject when missing subject', async () => {
            vitest_1.vi.mocked(auth_1.authenticate).mockImplementationOnce((req, res, next) => {
                req.user = { id: 'agent-1', role: 'AGENT' };
                next();
            });
            const response = await (0, supertest_1.default)(app)
                .post('/api/v1/cases')
                .send({ channel: 'EMAIL' });
            (0, vitest_1.expect)(response.status).toBe(400);
            (0, vitest_1.expect)(response.body.error).toBe('Validation failed');
            (0, vitest_1.expect)(response.body.fields).toHaveProperty('subject');
        });
    });
    (0, vitest_1.describe)('GET /api/v1/cases', () => {
        (0, vitest_1.it)('returns 200 with { items, pagination } capped limit', async () => {
            vitest_1.vi.mocked(auth_1.authenticate).mockImplementationOnce((req, res, next) => {
                req.user = { id: 'agent-1', role: 'AGENT' };
                next();
            });
            vitest_1.vi.mocked(case_service_1.CaseService.prototype.listCases).mockResolvedValueOnce({
                items: [{ id: 'case-xyz' }],
                nextCursor: undefined,
                hasMore: false
            });
            const response = await (0, supertest_1.default)(app)
                .get('/api/v1/cases?limit=5');
            (0, vitest_1.expect)(response.status).toBe(200);
            (0, vitest_1.expect)(response.body.items).toBeDefined();
            (0, vitest_1.expect)(response.body.pagination).toBeDefined();
            (0, vitest_1.expect)(response.body.pagination.limit).toBe(5);
        });
        (0, vitest_1.it)('returns next page with cursor, limit=200 is capped at 100 by schema', async () => {
            vitest_1.vi.mocked(auth_1.authenticate).mockImplementationOnce((req, res, next) => {
                req.user = { id: 'agent-1', role: 'AGENT' };
                next();
            });
            vitest_1.vi.mocked(case_service_1.CaseService.prototype.listCases).mockResolvedValueOnce({
                items: [{ id: 'case-abc' }],
                nextCursor: 'next-cursor-id',
                hasMore: true
            });
            const response = await (0, supertest_1.default)(app)
                .get('/api/v1/cases?limit=200&cursor=clhq3x4zq000008l412345678');
            (0, vitest_1.expect)(response.status).toBe(200);
            (0, vitest_1.expect)(response.body.pagination.limit).toBe(100); // Because zod .max(100)
        });
    });
    (0, vitest_1.describe)('PATCH /api/v1/cases/:id/status', () => {
        (0, vitest_1.it)('returns 409 when version is stale', async () => {
            vitest_1.vi.mocked(auth_1.authenticate).mockImplementationOnce((req, res, next) => {
                req.user = { id: 'agent-1', role: 'AGENT' };
                next();
            });
            vitest_1.vi.mocked(case_service_1.CaseService.prototype.transitionStatus).mockRejectedValueOnce(new errors_1.ConflictError('Case was modified by another user — please refresh'));
            const response = await (0, supertest_1.default)(app)
                .patch('/api/v1/cases/cuid-1/status')
                .send({ newStatus: 'ASSIGNED', version: 1 });
            (0, vitest_1.expect)(response.status).toBe(409);
            (0, vitest_1.expect)(response.body.error).toMatch(/modified by another user/);
        });
    });
});
