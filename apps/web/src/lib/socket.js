"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.socket = void 0;
const socket_io_client_1 = require("socket.io-client");
let socket;
if (typeof window !== 'undefined') {
    exports.socket = socket = (0, socket_io_client_1.io)(process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:4000', {
        auth: { token: '' }, // populated by session in components
        reconnectionDelayMax: 30_000,
        randomizationFactor: 0.5,
        autoConnect: true,
    });
}
