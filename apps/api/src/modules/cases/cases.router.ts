import { Router, Request, Response } from 'express';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody, validateQuery } from '../../middleware/validate';
import { CaseService } from './case.service';
import { CreateCaseSchema, UpdateStatusSchema, ListCasesQuerySchema } from './case.dto';

export const casesRouter = Router();
const caseService = new CaseService();

casesRouter.use(authenticate);

casesRouter.get('/', validateQuery(ListCasesQuerySchema), async (req: Request, res: Response) => {
  const query = req.query as any; // Fully parsed by Zod
  const result = await caseService.listCases(req.user!, query);
  
  res.json({
    items: result.items,
    pagination: {
      nextCursor: result.nextCursor,
      hasMore: result.hasMore,
      limit: query.limit,
    },
  });
});

casesRouter.post('/', validateBody(CreateCaseSchema), async (req: Request, res: Response) => {
  const newCase = await caseService.createCase(req.body, req.user!.id);
  res.status(201).json(newCase);
});

casesRouter.get('/search', async (_req: Request, res: Response) => {
  res.status(501).json({ error: 'Not Implemented' });
});

casesRouter.get('/:id', async (req: Request, res: Response) => {
  const caseRecord = await caseService.getCaseById(req.params.id, req.user!);
  res.json(caseRecord);
});

casesRouter.patch('/:id/status', validateBody(UpdateStatusSchema), async (req: Request, res: Response) => {
  const updatedCase = await caseService.transitionStatus(
    req.params.id,
    req.body.newStatus,
    req.user!.id,
    req.body.version
  );
  res.json(updatedCase);
});

casesRouter.post('/:id/notes', async (_req: Request, res: Response) => {
  res.status(501).json({ error: 'Not Implemented' });
});

casesRouter.get(
  '/:id/events',
  requireRole(['SUPERVISOR', 'OPERATIONS_MANAGER', 'ADMIN']),
  async (req: Request, res: Response) => {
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
  }
);
