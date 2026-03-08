"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const shared_1 = require("@ccmp/shared");
const sla_processor_1 = require("./processors/sla.processor");
async function bootstrap() {
    console.log('🚀 Background Workers Starting...');
    // Mount existing processors
    sla_processor_1.slaWorker.on('ready', () => console.log('✅ SLA Worker Active'));
    sla_processor_1.slaWorker.on('error', (err) => console.error('❌ SLA Worker Error:', err));
    // Mount daily CRON maintenance tasks
    await shared_1.maintenanceQueue.add('daily_cleanup', {}, {
        repeat: {
            pattern: '0 0 * * *', // Every midnight
        }
    });
    console.log('📅 Maintenance Cron Added');
}
bootstrap().catch(console.error);
process.on('SIGTERM', async () => {
    console.log('🛑 Shutting down workers gracefully...');
    await sla_processor_1.slaWorker.close();
    process.exit(0);
});
