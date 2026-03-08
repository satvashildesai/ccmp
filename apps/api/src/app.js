"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildApp = buildApp;
require("express-async-errors"); // MUST BE FIRST IMPORT
const express_1 = __importDefault(require("express"));
const pino_http_1 = __importDefault(require("pino-http"));
const logger_1 = require("./lib/logger");
const errors_1 = require("./lib/errors");
const auth_1 = require("./middleware/auth");
const cases_router_1 = require("./modules/cases/cases.router");
function buildApp() {
    const app = (0, express_1.default)();
    // ── Middleware ──────────────────────────────────────────────────────────
    app.use((0, pino_http_1.default)({ logger: logger_1.logger }));
    app.use(express_1.default.json({ limit: '10mb' }));
    app.use(express_1.default.urlencoded({ extended: true }));
    // ── Health ──────────────────────────────────────────────────────────────
    app.get('/health', (_req, res) => {
        res.json({ status: 'ok', ts: new Date().toISOString(), version: process.env.npm_package_version });
    });
    // ── Auth Middleware ───────────────────────────────────────────────────────
    app.use('/api/v1', auth_1.authenticate);
    // ── Routes (registered in index.ts after buildApp) ──────────────────────
    app.use('/api/v1/cases', cases_router_1.casesRouter);
    // ── 404 handler ─────────────────────────────────────────────────────────
    app.use((_req, res) => {
        res.status(404).json({ error: 'Not Found' });
    });
    // ── Global error handler ─────────────────────────────────────────────────
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    app.use((err, _req, res, _next) => {
        logger_1.logger.error({ err }, 'Unhandled error');
        // Handle circuit breaker open state (added Week 22)
        if (err.constructor?.name === 'OpenCircuitError') {
            res.status(503).json({ error: 'Service temporarily unavailable — circuit open' });
            return;
        }
        if (err instanceof errors_1.AppError) {
            res.status(err.statusCode).json({ error: err.message });
            return;
        }
        // Prisma errors
        if (err.code === 'P2025') {
            res.status(404).json({ error: 'Record not found' });
            return;
        }
        if (err.code === 'P2002') {
            res.status(409).json({ error: 'Resource already exists' });
            return;
        }
        res.status(500).json({
            error: process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message,
        });
    });
    return app;
}
