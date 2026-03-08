import { Router } from 'express';
import { prismaRead, prismaWrite } from '@ccmp/database';
import { logger } from '../../lib/logger.js';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { BadRequestError, NotFoundError } from '../../lib/errors.js';

export const surveyRouter = Router();

// Validation schema for survey response
const surveyResponseSchema = z.object({
  token: z.string().min(1),
  score: z.number().int().min(1).max(5),
  feedback: z.string().max(4000).optional(),
});

/**
 * Helper to verify and decode CSAT JWT tokens (HS256)
 */
function verifySurveyToken(token: string) {
  const secret = process.env.CSAT_TOKEN_SECRET;
  if (!secret) {
    logger.error('CSAT_TOKEN_SECRET is not configured');
    throw new Error('Server configuration error');
  }

  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] }) as { caseId: string; exp: number };
    return payload;
  } catch (err: any) {
    throw new BadRequestError('Invalid or expired survey token');
  }
}

// ── GET /survey/:token ────────────────────────────────────────────────────────
// Public endpoint. Check if token is valid and not already submitted
surveyRouter.get('/:token', async (req, res) => {
  const { token } = req.params;

  // 1. Verify token
  let payload;
  try {
    payload = verifySurveyToken(token);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Invalid token' });
    return;
  }

  // 2. Check for idempotency (already submitted)
  const existing = await prismaRead.csatResponse.findUnique({
    where: { token },
  });

  if (existing) {
    res.json({ valid: true, caseId: payload.caseId, alreadySubmitted: true });
    return;
  }

  res.json({ valid: true, caseId: payload.caseId, alreadySubmitted: false });
});

// ── POST /survey/respond ──────────────────────────────────────────────────────
// Public endpoint. Submit survey response.
surveyRouter.post('/respond', async (req, res) => {
  const parsed = surveyResponseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const { token, score, feedback } = parsed.data;

  // 1. Verify token structure
  const payload = verifySurveyToken(token);

  // 2. Check idempotency. If exists, immediately return success state
  const existing = await prismaRead.csatResponse.findUnique({
    where: { token },
  });

  if (existing) {
    res.json({ success: true, alreadySubmitted: true });
    return;
  }

  // 3. Ensure the case actually exists
  const caseRecord = await prismaRead.case.findUnique({
    where: { id: payload.caseId },
  });

  if (!caseRecord) {
    throw new NotFoundError('Associated case not found');
  }

  // 4. Save response securely
  await prismaWrite.csatResponse.create({
    data: {
      caseId: payload.caseId,
      token,
      score,
      feedback,
      submittedAt: new Date(),
      expiresAt: new Date(payload.exp * 1000), // JWT exp is in seconds
    },
  });

  logger.info({ caseId: payload.caseId, score }, 'CSAT response recorded');
  res.json({ success: true, alreadySubmitted: false });
});
