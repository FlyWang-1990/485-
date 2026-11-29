import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const files = ['index.html', 'workspace.js', 'hardware-integration.js', 'runtime-state.js'];
const bannedText = ['模拟已连接', '参数审计', '升级审计'];
const sourceDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const releaseDirectory = process.argv[2] ? resolve(process.argv[2]) : null;

async function runtimeTextFiles(directory) {
  const results = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) results.push(...await runtimeTextFiles(path));
    else if (entry.isFile() && /\.(?:html|css|js)$/i.test(entry.name)) results.push(path);
  }
  return results;
}

if (!releaseDirectory) {
  console.error('FAIL: expected a Release UI directory argument');
  process.exitCode = 1;
} else {
  const errors = [];
  for (const file of files) {
    try {
      const [source, release] = await Promise.all([
        readFile(join(sourceDirectory, file)),
        readFile(join(releaseDirectory, file)),
      ]);
      const sourceHash = createHash('sha256').update(source).digest('hex');
      const releaseHash = createHash('sha256').update(release).digest('hex');
      if (sourceHash !== releaseHash) errors.push(`${file}: hash mismatch`);
    } catch (error) {
      errors.push(`${file}: ${error.message}`);
    }
  }

  try {
    for (const path of await runtimeTextFiles(releaseDirectory)) {
      const file = relative(releaseDirectory, path);
      const textContent = await readFile(path, 'utf8');
      for (const text of bannedText) {
        if (textContent.includes(text)) errors.push(`${file}: banned text "${text}"`);
      }
    }
  } catch (error) {
    errors.push(`delivery scan: ${error.message}`);
  }

  if (errors.length) {
    console.error(`FAIL:\n${errors.join('\n')}`);
    process.exitCode = 1;
  } else {
    console.log(`PASS: ${files.length} Release UI files match source and contain no banned delivery text`);
  }
}
