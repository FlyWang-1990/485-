import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('desktop port scanner falls back to the Windows SERIALCOMM registry map', async () => {
  const source = await readFile(new URL('../../src/desktop/Serial/PortScanner.cs', import.meta.url), 'utf8');
  assert.match(source, /HARDWARE\\DEVICEMAP\\SERIALCOMM/);
  assert.match(source, /Registry\.LocalMachine/);
  assert.match(source, /Union|Concat/);
});
