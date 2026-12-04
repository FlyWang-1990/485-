import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultManifestUrl = new URL('../../docs/protocols/user-protocol-baseline.json', import.meta.url);

async function sha256(path) {
  const bytes = await readFile(path);
  return createHash('sha256').update(bytes).digest('hex');
}

export async function auditProtocolBaseline(manifestUrl = defaultManifestUrl) {
  const resolvedManifestUrl = manifestUrl instanceof URL ? manifestUrl : pathToFileURL(resolve(manifestUrl));
  const manifest = JSON.parse(await readFile(resolvedManifestUrl, 'utf8'));
  const documents = await Promise.all(manifest.documents.map(async document => {
    try {
      const info = await stat(document.path);
      const actualSha256 = await sha256(document.path);
      const unchanged = info.size === document.size && actualSha256 === document.sha256;
      return {
        sourceId: document.sourceId,
        family: document.family,
        path: document.path,
        status: unchanged ? 'unchanged' : 'changed',
        expectedSize: document.size,
        actualSize: info.size,
        expectedSha256: document.sha256,
        actualSha256,
      };
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      return { sourceId: document.sourceId, family: document.family, path: document.path, status: 'missing' };
    }
  }));

  const manifestPath = fileURLToPath(resolvedManifestUrl);
  const libraryPath = resolve(dirname(manifestPath), manifest.libraryFile);
  await import(`${pathToFileURL(libraryPath).href}?baseline=${Date.now()}`);
  const entries = globalThis.LinkbusProtocolLibraryEntries || [];
  const counts = { xa: 0, om: 0, tb: 0, aio: 0 };
  for (const entry of entries) if (entry.protocol in counts) counts[entry.protocol]++;
  const activeDocuments = manifest.documents.filter(document => document.runtimeEnabled !== false);
  const baselineSourceIds = [...new Set(activeDocuments.map(document => document.sourceId))].sort();
  const librarySources = new Set(entries.flatMap(entry => [...String(entry.source).matchAll(/S\d+/g)].map(match => match[0])));
  const coveredSourceIds = baselineSourceIds.filter(sourceId => librarySources.has(sourceId));

  return {
    baseline: manifest.name,
    checkedAt: new Date().toISOString(),
    documents,
    library: {
      totalEntries: entries.length,
      counts,
      coveredSourceIds,
      missingSourceIds: baselineSourceIds.filter(sourceId => !librarySources.has(sourceId)),
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await auditProtocolBaseline(process.argv[2] || defaultManifestUrl);
  console.log(JSON.stringify(result, null, 2));
  if (result.documents.some(document => document.status !== 'unchanged') || result.library.missingSourceIds.length) process.exitCode = 1;
}
