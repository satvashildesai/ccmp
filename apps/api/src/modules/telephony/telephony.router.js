"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setActiveEslAdapter = exports.activeEslAdapter = exports.telephonyRouter = void 0;
const express_1 = require("express");
const auth_1 = require("../../middleware/auth");
const logger_1 = require("../../lib/logger");
exports.telephonyRouter = (0, express_1.Router)();
// Notice: In the real app, this eslAdapter would be a singleton.
// For the sake of routing, we will require the singleton exported from elsewhere,
// or we will attach it to `req.app.locals` in index.ts. 
// We will export a setter or just globally declare it.
exports.activeEslAdapter = null;
const setActiveEslAdapter = (adapter) => {
    exports.activeEslAdapter = adapter;
};
exports.setActiveEslAdapter = setActiveEslAdapter;
exports.telephonyRouter.post('/pause', auth_1.authenticate, async (req, res) => {
    const { callUuid } = req.body;
    if (!callUuid)
        return res.status(400).json({ error: 'callUuid required' });
    if (!exports.activeEslAdapter)
        return res.status(500).json({ error: 'ESL Adapter not initialized' });
    try {
        await exports.activeEslAdapter.pauseRecording(callUuid, req.user?.id || 'system');
        return res.status(200).json({ status: 'paused', callUuid });
    }
    catch (err) {
        logger_1.logger.error({ err, callUuid }, 'Failed to pause recording');
        return res.status(500).json({ error: err.message });
    }
});
exports.telephonyRouter.post('/resume', auth_1.authenticate, async (req, res) => {
    const { callUuid } = req.body;
    if (!callUuid)
        return res.status(400).json({ error: 'callUuid required' });
    if (!exports.activeEslAdapter)
        return res.status(500).json({ error: 'ESL Adapter not initialized' });
    try {
        await exports.activeEslAdapter.resumeRecording(callUuid, req.user?.id || 'system');
        return res.status(200).json({ status: 'resumed', callUuid });
    }
    catch (err) {
        logger_1.logger.error({ err, callUuid }, 'Failed to resume recording');
        return res.status(500).json({ error: err.message });
    }
});
