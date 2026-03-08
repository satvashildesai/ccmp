import { maintenanceQueue } from '@ccmp/shared';
import { slaWorker } from './processors/sla.processor.js';
import {
  recordingIngestWorker,
} from './processors/recording-retention.processor.js';

async function bootstrap() {
  console.log('🚀 Background Workers Starting...');

  // SLA worker
  slaWorker.on('ready', () => console.log('✅ SLA Worker Active'));
  slaWorker.on('error', (err: Error) => console.error('❌ SLA Worker Error:', err));

  // Recording ingest worker
  recordingIngestWorker.on('ready', () => console.log('✅ Recording Ingest Worker Active'));
  recordingIngestWorker.on('error', (err: Error) =>
    console.error('❌ Recording Ingest Worker Error:', err),
  );

  // Daily maintenance cron (midnight)
  await maintenanceQueue.add('daily_cleanup', {}, {
    repeat: { pattern: '0 0 * * *' },
    jobId: 'daily_cleanup_cron',
  });

  // Daily recording retention cron (1am)
  await maintenanceQueue.add('recording_retention', {}, {
    repeat: { pattern: '0 1 * * *' },
    jobId: 'recording_retention_cron',
  });

  console.log('📅 Maintenance & Retention Crons Added');
}

bootstrap().catch(console.error);

process.on('SIGTERM', async () => {
  console.log('🛑 Shutting down workers gracefully...');
  await slaWorker.close();
  await recordingIngestWorker.close();
  process.exit(0);
});
