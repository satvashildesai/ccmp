"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authenticate = authenticate;
exports.requireRole = requireRole;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const jwks_rsa_1 = __importDefault(require("jwks-rsa"));
const logger_1 = require("../lib/logger");
const client = (0, jwks_rsa_1.default)({
    jwksUri: `${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM || 'ccmp'}/protocol/openid-connect/certs`,
    cache: true,
    rateLimit: true,
    jwksRequestsPerMinute: 10,
});
function getSigningKey(header) {
    return new Promise((resolve, reject) => {
        client.getSigningKey(header.kid, (err, key) => {
            if (err)
                return reject(err);
            resolve(key.getPublicKey());
        });
    });
}
async function authenticate(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Unauthorized', message: 'Missing Bearer token' });
        return;
    }
    const token = authHeader.slice(7);
    try {
        // Decode header first to get kid
        const decoded = jsonwebtoken_1.default.decode(token, { complete: true });
        if (!decoded || typeof decoded === 'string') {
            res.status(401).json({ error: 'Unauthorized', message: 'Invalid token format' });
            return;
        }
        const signingKey = await getSigningKey(decoded.header);
        const payload = jsonwebtoken_1.default.verify(token, signingKey, {
            algorithms: ['RS256'],
            issuer: `${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM || 'ccmp'}`,
        });
        const roles = payload.realm_access?.roles || [];
        const role = ['AGENT', 'SENIOR_AGENT', 'SUPERVISOR', 'QA_ANALYST', 'OPERATIONS_MANAGER', 'COMPLIANCE_OFFICER', 'ADMIN']
            .find(r => roles.includes(r));
        if (!role) {
            res.status(403).json({ error: 'Forbidden', message: 'No valid CCMP role assigned' });
            return;
        }
        req.user = {
            id: payload.sub,
            email: payload.email || payload.preferred_username || '',
            role,
            sessionId: payload.sid || payload.jti || '',
            firstName: payload.given_name,
            lastName: payload.family_name,
        };
        next();
    }
    catch (err) {
        logger_1.logger.warn({ err }, 'Token verification failed');
        if (err instanceof jsonwebtoken_1.default.TokenExpiredError) {
            res.status(401).json({ error: 'Unauthorized', message: 'Token expired' });
        }
        else {
            res.status(401).json({ error: 'Unauthorized', message: 'Invalid token' });
        }
    }
}
function requireRole(roles) {
    return async (req, res, next) => {
        // Run authenticate first
        await new Promise((resolve) => authenticate(req, res, () => resolve()));
        // If authenticate already responded (error), stop here
        if (res.headersSent)
            return;
        if (!req.user || !roles.includes(req.user.role)) {
            res.status(403).json({ error: 'Forbidden', message: `Requires one of: ${roles.join(', ')}` });
            return;
        }
        next();
    };
}
