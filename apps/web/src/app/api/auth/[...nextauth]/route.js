"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.POST = exports.GET = exports.authOptions = void 0;
const next_auth_1 = __importDefault(require("next-auth"));
const keycloak_1 = __importDefault(require("next-auth/providers/keycloak"));
exports.authOptions = {
    providers: [
        (0, keycloak_1.default)({
            clientId: process.env.KEYCLOAK_CLIENT_ID || 'ccmp-web',
            clientSecret: process.env.KEYCLOAK_CLIENT_SECRET || '',
            issuer: `${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM || 'ccmp'}`,
        }),
    ],
    callbacks: {
        async jwt({ token, account, profile }) {
            if (account) {
                token.accessToken = account.access_token;
                token.refreshToken = account.refresh_token;
                token.idToken = account.id_token;
                // Extract CCMP role from Keycloak realm_access
                const roles = profile?.realm_access?.roles || [];
                token.role = ['AGENT', 'SENIOR_AGENT', 'SUPERVISOR', 'QA_ANALYST', 'OPERATIONS_MANAGER', 'COMPLIANCE_OFFICER', 'ADMIN']
                    .find((r) => roles.includes(r)) || 'AGENT';
            }
            return token;
        },
        async session({ session, token }) {
            session.accessToken = token.accessToken;
            session.user.role = token.role;
            session.user.id = token.sub;
            return session;
        },
    },
    pages: {
        signIn: '/login',
        error: '/auth/error',
    },
};
const handler = (0, next_auth_1.default)(exports.authOptions);
exports.GET = handler;
exports.POST = handler;
