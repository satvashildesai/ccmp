import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { EslAdapter } from './esl.adapter';
import { logger } from '../../lib/logger';

export const telephonyRouter = Router();

// Notice: In the real app, this eslAdapter would be a singleton.
// For the sake of routing, we will require the singleton exported from elsewhere,
// or we will attach it to `req.app.locals` in index.ts. 
// We will export a setter or just globally declare it.
export let activeEslAdapter: EslAdapter | null = null;
export const setActiveEslAdapter = (adapter: EslAdapter) => {
  activeEslAdapter = adapter;
};

telephonyRouter.post('/pause', authenticate, async (req: any, res) => {
  const { callUuid } = req.body;
  if (!callUuid) return res.status(400).json({ error: 'callUuid required' });

  if (!activeEslAdapter) return res.status(500).json({ error: 'ESL Adapter not initialized' });

  try {
    await activeEslAdapter.pauseRecording(callUuid, req.user?.id || 'system');
    return res.status(200).json({ status: 'paused', callUuid });
  } catch (err: any) {
    logger.error({ err, callUuid }, 'Failed to pause recording');
    return res.status(500).json({ error: err.message });
  }
});

telephonyRouter.post('/resume', authenticate, async (req: any, res) => {
  const { callUuid } = req.body;
  if (!callUuid) return res.status(400).json({ error: 'callUuid required' });

  if (!activeEslAdapter) return res.status(500).json({ error: 'ESL Adapter not initialized' });

  try {
    await activeEslAdapter.resumeRecording(callUuid, req.user?.id || 'system');
    return res.status(200).json({ status: 'resumed', callUuid });
  } catch (err: any) {
    logger.error({ err, callUuid }, 'Failed to resume recording');
    return res.status(500).json({ error: err.message });
  }
});
