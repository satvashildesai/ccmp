import { maintenanceQueue } from '@ccmp/shared';
import { slaWorker } from './processors/sla.processor';

async function bootstrap() {
  console.log('🚀 Background Workers Starting...');

  // Mount existing processors
  slaWorker.on('ready', () => console.log('✅ SLA Worker Active'));
  slaWorker.on('error', (err) => console.error('❌ SLA Worker Error:', err));

  // Mount daily CRON maintenance tasks
  await maintenanceQueue.add('daily_cleanup', {}, {
    repeat: {
      pattern: '0 0 * * *', // Every midnight
    }
  });

  console.log('📅 Maintenance Cron Added');
}

bootstrap().catch(console.error);

process.on('SIGTERM', async () => {
  console.log('🛑 Shutting down workers gracefully...');
  await slaWorker.close();
  process.exit(0);
});
