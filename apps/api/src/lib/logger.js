"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = void 0;
const pino_1 = __importDefault(require("pino"));
// PII scrubbing serialiser
const PII_PATTERNS = [
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, // email
    /\b\d{16}\b/g, // credit card
    /\+?[\d\s\-().]{10,}/g, // phone
    /\b\d{3}-\d{2}-\d{4}\b/g, // SSN
];
function scrubPii(value) {
    let result = value;
    PII_PATTERNS.forEach(pattern => { result = result.replace(pattern, '[REDACTED]'); });
    return result;
}
exports.logger = (0, pino_1.default)({
    level: process.env.LOG_LEVEL || 'info',
    serializers: {
        err: pino_1.default.stdSerializers.err,
        req: (req) => ({ method: req.method, url: req.url, id: req.id }),
        res: (res) => ({ statusCode: res.statusCode }),
    },
    formatters: {
        log: (obj) => {
            let cache = [];
            const str = JSON.stringify(obj, (key, value) => {
                if (typeof value === 'object' && value !== null) {
                    if (cache.includes(value))
                        return '[Circular]';
                    cache.push(value);
                }
                return value;
            });
            cache = null;
            return JSON.parse(scrubPii(str));
        },
    },
});
