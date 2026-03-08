"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ListCasesQuerySchema = exports.UpdateStatusSchema = exports.CreateCaseSchema = void 0;
const zod_1 = require("zod");
const database_1 = require("@ccmp/database");
exports.CreateCaseSchema = zod_1.z.object({
    subject: zod_1.z.string().min(3).max(255),
    description: zod_1.z.string().optional(),
    channel: zod_1.z.nativeEnum(database_1.CaseChannel),
    priority: zod_1.z.nativeEnum(database_1.CasePriority).default('MEDIUM'),
    customerEmail: zod_1.z.string().email().optional(),
    customerPhone: zod_1.z.string().optional(),
    queueId: zod_1.z.string().cuid().optional(),
    metadata: zod_1.z.record(zod_1.z.unknown()).default({}),
});
exports.UpdateStatusSchema = zod_1.z.object({
    newStatus: zod_1.z.enum(['NEW', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_ON_CUSTOMER', 'ESCALATED', 'PENDING_CLOSURE', 'RESOLVED', 'CLOSED']),
    version: zod_1.z.number().int().positive(),
    reason: zod_1.z.string().optional(),
});
exports.ListCasesQuerySchema = zod_1.z.object({
    cursor: zod_1.z.string().cuid().optional(),
    limit: zod_1.z.coerce.number().int().min(1).default(25).transform(v => Math.min(v, 100)),
    status: zod_1.z.enum(['NEW', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_ON_CUSTOMER', 'ESCALATED', 'PENDING_CLOSURE', 'RESOLVED', 'CLOSED']).optional(),
    priority: zod_1.z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
    channel: zod_1.z.enum(['PHONE', 'EMAIL', 'CHAT', 'SOCIAL', 'WALK_IN']).optional(),
});
