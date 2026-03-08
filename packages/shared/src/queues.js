"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.telephonyQueue = exports.maintenanceQueue = exports.csatQueue = exports.dlqQueue = exports.slaQueue = void 0;
const bullmq_1 = require("bullmq");
const connection = {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
};
const defaultJobOptions = {
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 500 },
};
const queueConfig = {
    connection,
    defaultJobOptions,
};
// Queues referenced across the monorepo
exports.slaQueue = new bullmq_1.Queue('sla', queueConfig);
exports.dlqQueue = new bullmq_1.Queue('sla-dlq', queueConfig);
exports.csatQueue = new bullmq_1.Queue('csat', queueConfig);
exports.maintenanceQueue = new bullmq_1.Queue('maintenance', queueConfig);
exports.telephonyQueue = new bullmq_1.Queue('telephony', queueConfig);
