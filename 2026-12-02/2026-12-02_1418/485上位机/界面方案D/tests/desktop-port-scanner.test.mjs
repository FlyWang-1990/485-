import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('desktop port scanner falls back to the Windows SERIALCOMM registry map', async () => {
  const source = await readFile(new URL('../../src/desktop/Serial/PortScanner.cs', import.meta.url), 'utf8');
  assert.match(source, /HARDWARE\\DEVICEMAP\\SERIALCOMM/);
  assert.match(source, /Registry\.LocalMachine/);
  assert.match(source, /Union|Concat/);
});

test('automatic probing commits the connection with the probe start timestamp', async () => {
  const source = await readFile(new URL('../../src/desktop/Serial/SerialHost.cs', import.meta.url), 'utf8');
  const automaticProbe = source.match(/else\s*\{\s*\/\/ 自动选口：[\s\S]*?if \(!committed && fallback is not null\)/)?.[0] || '';

  const openedAt = automaticProbe.indexOf('probe = OpenRaw(info);');
  const startedAt = automaticProbe.indexOf('var probeStartedAt = NowMs();');
  const readAt = automaticProbe.indexOf('active = ReadProbe(probe, AutoProbeMs);');
  const committedAt = automaticProbe.indexOf('CommitConnection(probe, info, false, probeStartedAt);');

  assert.ok(openedAt >= 0, 'automatic probing must open the real candidate port');
  assert.ok(startedAt > openedAt, 'probe start must be captured after the candidate port opens');
  assert.ok(readAt > startedAt, 'probe start must be captured before ReadProbe can record RX');
  assert.ok(committedAt > readAt, 'the active candidate must commit with the captured probe start');
  assert.match(source, /private void CommitConnection\(SerialPort port, PortInfo info, bool silent, long\? connectionStartedAt = null\)/);
  assert.match(source, /_connectedAtMs = connectionStartedAt \?\? NowMs\(\);/);
  assert.match(source, /CommitConnection\(OpenRaw\(info\), info, false\);/);
  assert.match(source, /CommitConnection\(OpenRaw\(fallback\), fallback, true\);/);
});
