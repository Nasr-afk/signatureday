/**
 * Delete Cloudinary images uploaded before Jan 24, 2026.
 *
 * Requirements (add to .env if missing):
 *   CLOUDINARY_CLOUD_NAME   - already in .env
 *   CLOUDINARY_API_KEY      - from Cloudinary Dashboard → Settings → Access Keys
 *   CLOUDINARY_API_SECRET   - from Cloudinary Dashboard → Settings → Access Keys
 *
 * Usage:
 *   Dry-run (lists what WOULD be deleted, safe):
 *     node scripts/delete-old-cloudinary-images.js --dry-run
 *
 *   Live deletion:
 *     node scripts/delete-old-cloudinary-images.js
 */

import dotenv from 'dotenv';
import fetch from 'node-fetch';

dotenv.config();

// ─── Config ──────────────────────────────────────────────────────────────────
const CLOUD_NAME  = process.env.CLOUDINARY_CLOUD_NAME;
const API_KEY     = process.env.CLOUDINARY_API_KEY;
const API_SECRET  = process.env.CLOUDINARY_API_SECRET;

/** Images strictly before this date will be deleted */
const CUTOFF_DATE = new Date('2026-01-24T00:00:00.000Z');

const DRY_RUN = process.argv.includes('--dry-run');
const BASE_URL = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}`;

// Basic Auth header (api_key:api_secret, base64-encoded)
const AUTH_HEADER = `Basic ${Buffer.from(`${API_KEY}:${API_SECRET}`).toString('base64')}`;

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Paginate through all image resources and collect public_ids
 * whose created_at is before CUTOFF_DATE.
 */
async function collectOldPublicIds() {
  const toDelete = [];
  let nextCursor = null;
  let page = 0;

  console.log(`Scanning Cloudinary resources (cutoff: ${CUTOFF_DATE.toISOString()})…\n`);

  do {
    page++;
    const url = new URL(`${BASE_URL}/resources/image`);
    url.searchParams.set('max_results', '500');
    if (nextCursor) url.searchParams.set('next_cursor', nextCursor);

    const res = await fetch(url.toString(), {
      headers: { Authorization: AUTH_HEADER }
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Cloudinary list failed (page ${page}): ${res.status} — ${text}`);
    }

    const data = await res.json();
    const resources = data.resources ?? [];

    let matchCount = 0;
    for (const r of resources) {
      if (new Date(r.created_at) < CUTOFF_DATE) {
        toDelete.push(r.public_id);
        matchCount++;
      }
    }

    console.log(`  Page ${page}: ${resources.length} resources scanned, ${matchCount} match cutoff`);
    nextCursor = data.next_cursor ?? null;
  } while (nextCursor);

  return toDelete;
}

/**
 * Delete public IDs in batches of 100 (Cloudinary API limit per call).
 * In dry-run mode, just logs what would be deleted.
 */
async function deleteInBatches(publicIds) {
  const BATCH_SIZE = 100;
  let totalDeleted = 0;
  let batchNum = 0;

  for (let i = 0; i < publicIds.length; i += BATCH_SIZE) {
    batchNum++;
    const batch = publicIds.slice(i, i + BATCH_SIZE);
    const preview = batch.slice(0, 3).join(', ') + (batch.length > 3 ? ` … (+${batch.length - 3} more)` : '');

    if (DRY_RUN) {
      console.log(`  [DRY RUN] Batch ${batchNum}: would delete ${batch.length} — ${preview}`);
      totalDeleted += batch.length;
      continue;
    }

    // Build DELETE request with public_ids[] query params
    const url = new URL(`${BASE_URL}/resources/image/upload`);
    batch.forEach(id => url.searchParams.append('public_ids[]', id));

    const res = await fetch(url.toString(), {
      method: 'DELETE',
      headers: { Authorization: AUTH_HEADER }
    });

    if (!res.ok) {
      const text = await res.text();
      console.error(`  Batch ${batchNum} failed: ${res.status} — ${text}`);
      continue;
    }

    const result = await res.json();
    const deletedCount = Object.keys(result.deleted ?? {}).length;
    const notFoundCount = Object.keys(result.deleted_counts?.not_found ?? {}).length;

    totalDeleted += deletedCount;
    console.log(
      `  Batch ${batchNum}: deleted ${deletedCount}` +
      (notFoundCount ? `, ${notFoundCount} not found` : '') +
      ` — ${preview}`
    );

    // Small delay to avoid hammering the API
    await new Promise(r => setTimeout(r, 200));
  }

  return totalDeleted;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function run() {
  // Validate credentials
  if (!CLOUD_NAME || !API_KEY || !API_SECRET) {
    console.error(
      '\n❌  Missing Cloudinary credentials.\n' +
      '   Ensure these are set in backend/.env:\n' +
      '     CLOUDINARY_CLOUD_NAME\n' +
      '     CLOUDINARY_API_KEY       ← get from Cloudinary Dashboard → Settings → Access Keys\n' +
      '     CLOUDINARY_API_SECRET    ← same place\n'
    );
    process.exit(1);
  }

  if (DRY_RUN) {
    console.log('════════════════════════════════════════════════');
    console.log('  DRY RUN MODE — nothing will actually be deleted');
    console.log('════════════════════════════════════════════════\n');
  } else {
    console.log('⚠️  LIVE MODE — images WILL be permanently deleted from Cloudinary\n');
  }

  console.log(`Cloud:   ${CLOUD_NAME}`);
  console.log(`Cutoff:  ${CUTOFF_DATE.toDateString()} (images before this date)\n`);

  // Step 1: collect
  const toDelete = await collectOldPublicIds();

  console.log(`\nTotal images to delete: ${toDelete.length}`);

  if (toDelete.length === 0) {
    console.log('Nothing to delete. Exiting.\n');
    process.exit(0);
  }

  // Step 2: delete
  console.log(`\n${DRY_RUN ? 'Simulating' : 'Deleting'} in batches of 100…\n`);
  const deletedCount = await deleteInBatches(toDelete);

  console.log(
    `\n✅  Done. ${DRY_RUN ? 'Would have deleted' : 'Successfully deleted'} ${deletedCount} image(s).\n`
  );
}

run().catch(err => {
  console.error('\n❌  Fatal error:', err.message);
  process.exit(1);
});
