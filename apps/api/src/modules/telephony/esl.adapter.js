"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EslAdapter = void 0;
const modesl_1 = __importDefault(require("modesl"));
const logger_js_1 = require("../../lib/logger.js");
const redis_1 = require("redis");
const shared_1 = require("@ccmp/shared");
const database_1 = require("@ccmp/database");
class EslAdapter {
    conn = null;
    attempt = 0;
    backoffs = [1000, 2000, 4000, 8000, 16000, 30000];
    redisClient;
    constructor() {
        this.redisClient = (0, redis_1.createClient)({ url: process.env.REDIS_URL || 'redis://localhost:6379' });
        this.redisClient.connect().catch((err) => logger_js_1.logger.error({ err }, 'Redis connection failed in EslAdapter'));
    }
    connect() {
        return new Promise((resolve) => {
            const password = process.env.FREESWITCH_ESL_PASSWORD || 'ClueCon';
            logger_js_1.logger.info('Connecting to FreeSWITCH Inbound ESL...');
            this.conn = new modesl_1.default.Connection('127.0.0.1', 8021, password, () => {
                logger_js_1.logger.info('ESL connected');
                this.attempt = 0;
                this.subscribeToEvents();
                resolve();
            });
            this.conn.on('error', (err) => {
                logger_js_1.logger.error({ err }, 'ESL connection error');
                this.scheduleReconnect();
            });
        });
    }
    scheduleReconnect() {
        const delay = this.backoffs[Math.min(this.attempt, this.backoffs.length - 1)];
        this.attempt++;
        logger_js_1.logger.info(`Reconnecting ESL in ${delay}ms (attempt ${this.attempt})...`);
        setTimeout(() => this.connect().catch(() => { }), delay);
    }
    subscribeToEvents() {
        if (!this.conn)
            return;
        this.conn.events('json', 'CHANNEL_ANSWER CHANNEL_HANGUP_COMPLETE');
        this.conn.on('esl::event::CHANNEL_ANSWER::*', async (event) => {
            await this.onCallAnswered(event).catch((err) => logger_js_1.logger.error({ err }, 'onCallAnswered error'));
        });
        this.conn.on('esl::event::CHANNEL_HANGUP_COMPLETE::*', async (event) => {
            await this.onCallEnded(event).catch((err) => logger_js_1.logger.error({ err }, 'onCallEnded error'));
        });
    }
    async onCallAnswered(event) {
        const uuid = event.getHeader('Caller-Unique-ID') || event.getHeader('Unique-ID');
        if (!uuid)
            return;
        logger_js_1.logger.info({ uuid }, 'CHANNEL_ANSWER received');
        // Create PHONE case via BullMQ job — not inline, to prevent blocking ESL event loop
        await shared_1.telephonyQueue.add('create_phone_case', { uuid }, { jobId: `telephony_answer_${uuid}`, removeOnComplete: { count: 100 } });
        // Store call state in Redis hash — caseId/agentId will be filled by the worker
        await this.redisClient.hSet(`ccmp:call:${uuid}`, {
            caseId: '',
            agentId: '',
            status: 'answered',
            startedAt: new Date().toISOString(),
        });
    }
    async onCallEnded(event) {
        const uuid = event.getHeader('Caller-Unique-ID') || event.getHeader('Unique-ID');
        if (!uuid)
            return;
        const duration = parseInt(event.getHeader('variable_billsec') || '0', 10);
        logger_js_1.logger.info({ uuid, duration }, 'CHANNEL_HANGUP_COMPLETE received');
        // Fetch CDR state and record call_ended event
        const callData = await this.redisClient.hGetAll(`ccmp:call:${uuid}`);
        if (callData?.caseId) {
            await database_1.prismaWrite.caseEvent.create({
                data: {
                    caseId: callData.caseId,
                    eventType: 'telephony.call_ended',
                    payload: { duration, uuid },
                },
            });
        }
        await this.redisClient.del(`ccmp:call:${uuid}`);
    }
    async pauseRecording(callUuid, actorId) {
        if (!this.conn)
            throw new Error('ESL not connected');
        this.conn.bgapi(`uuid_record ${callUuid} pause`);
        // Always create AuditLog — even for AGENT role
        await database_1.prismaWrite.auditLog.create({
            data: {
                action: 'recording_paused',
                resourceType: 'TELEPHONY',
                resourceId: callUuid,
                actorId,
                payload: { callUuid },
            },
        });
    }
    async resumeRecording(callUuid, actorId) {
        if (!this.conn)
            throw new Error('ESL not connected');
        this.conn.bgapi(`uuid_record ${callUuid} resume`);
        // Always create AuditLog — even for AGENT role
        await database_1.prismaWrite.auditLog.create({
            data: {
                action: 'recording_resumed',
                resourceType: 'TELEPHONY',
                resourceId: callUuid,
                actorId,
                payload: { callUuid },
            },
        });
    }
}
exports.EslAdapter = EslAdapter;
