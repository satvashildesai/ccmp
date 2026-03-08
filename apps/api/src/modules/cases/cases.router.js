"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.casesRouter = void 0;
const express_1 = require("express");
const auth_1 = require("../../middleware/auth");
const validate_1 = require("../../middleware/validate");
const case_service_1 = require("./case.service");
const case_dto_1 = require("./case.dto");
exports.casesRouter = (0, express_1.Router)();
const caseService = new case_service_1.CaseService();
exports.casesRouter.use(auth_1.authenticate);
exports.casesRouter.get('/', (0, validate_1.validateQuery)(case_dto_1.ListCasesQuerySchema), async (req, res) => {
    const query = req.query; // Fully parsed by Zod
    const result = await caseService.listCases(req.user, query);
    res.json({
        items: result.items,
        pagination: {
            nextCursor: result.nextCursor,
            hasMore: result.hasMore,
            limit: query.limit,
        },
    });
});
exports.casesRouter.post('/', (0, validate_1.validateBody)(case_dto_1.CreateCaseSchema), async (req, res) => {
    const newCase = await caseService.createCase(req.body, req.user.id);
    res.status(201).json(newCase);
});
exports.casesRouter.get('/search', async (_req, res) => {
    res.status(501).json({ error: 'Not Implemented' });
});
exports.casesRouter.get('/:id', async (req, res) => {
    const caseRecord = await caseService.getCaseById(req.params.id, req.user);
    res.json(caseRecord);
});
exports.casesRouter.patch('/:id/status', (0, validate_1.validateBody)(case_dto_1.UpdateStatusSchema), async (req, res) => {
    const updatedCase = await caseService.transitionStatus(req.params.id, req.body.newStatus, req.user.id, req.body.version);
    res.json(updatedCase);
});
exports.casesRouter.post('/:id/notes', async (_req, res) => {
    res.status(501).json({ error: 'Not Implemented' });
});
exports.casesRouter.get('/:id/events', (0, auth_1.requireRole)(['SUPERVISOR', 'OPERATIONS_MANAGER', 'ADMIN']), async (req, res) => {
    // The instructions say "Get case events timeline", but the getCaseById already fetches events via relations.
    // Wait, the prompt states: `GET /:id/events | SUPERVISOR+ | Get case events timeline`
    // Let's implement a direct query for it using prismaRead here, since service method for just events wasn't defined in 4a.
    // We didn't define getCaseEvents in CaseService, so we can do it inline or call getCaseById and map it.
    // However, getCaseById uses read enforcement that SUPERVISOR bypasses.
    // Simplest is to fetch directly using prismaRead since no service method explicitly outlined.
    const { prismaRead } = await import('@ccmp/database');
    const events = await prismaRead.caseEvent.findMany({
        where: { caseId: req.params.id },
        orderBy: { createdAt: 'desc' },
        include: { actor: { select: { id: true, firstName: true, lastName: true } } }
    });
    res.json(events);
});
