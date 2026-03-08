import { MeiliSearch } from 'meilisearch';

const MEILI_HOST = process.env.MEILI_HOST || 'http://localhost:7700';
const MEILI_MASTER_KEY = process.env.MEILI_MASTER_KEY || 'ccmp_master_key';

export const meiliClient = new MeiliSearch({
  host: MEILI_HOST,
  apiKey: MEILI_MASTER_KEY,
});

/**
 * Ensures the `cases` index exists with proper filterable and searchable attributes.
 */
export async function setupIndexes() {
  try {
    const index = meiliClient.index('cases');

    // These attributes can be used in the `filter` query mechanism (e.g. role-scoping)
    await index.updateFilterableAttributes([
      'status',
      'priority',
      'channel',
      'assignedToId',
      'teamId',
      'queueId',
    ]);

    // These are full-text searchable
    await index.updateSearchableAttributes([
      'subject',
      'description',
      'caseNumber',
      'customerEmail',
      'customerPhone',
    ]);

    await index.updateSortableAttributes(['createdAt', 'updatedAt', 'slaDueAt']);

    console.log('✅ MeiliSearch: `cases` index configured successfully');
  } catch (error: any) {
    console.warn(`⚠️ MeiliSearch: Failed to setup indexes (${error.message}). Is Meilisearch running?`);
  }
}

/**
 * Upserts a Case document into Meilisearch.
 * Non-blocking: Caught gracefully if the connection drops.
 */
export async function indexCase(caseData: any) {
  try {
    await meiliClient.index('cases').addDocuments([caseData]);
  } catch (error: any) {
    console.warn(`⚠️ MeiliSearch: Failed to index case ${caseData.id} (${error.message})`);
  }
}

/**
 * Removes a Case document from Meilisearch.
 */
export async function deleteIndex(caseId: string) {
  try {
    await meiliClient.index('cases').deleteDocument(caseId);
  } catch (error: any) {
    console.warn(`⚠️ MeiliSearch: Failed to delete index for case ${caseId} (${error.message})`);
  }
}
