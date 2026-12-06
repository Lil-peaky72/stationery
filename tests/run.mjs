// Runs every tests/*.test.mjs file and fails if any of them fails.  Use:  npm test
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

let failed = 0;
for (const file of readdirSync(new URL('.', import.meta.url)).filter((name) => name.endsWith('.test.mjs')).sort()) {
  const run = spawnSync(process.execPath, [new URL(file, import.meta.url).pathname], { encoding: 'utf8' });
  const lines = (run.stdout + run.stderr).trim().split('\n');
  const summary = lines.filter((line) => /checks passed|FAIL/.test(line)).join(' | ') || lines.slice(-1)[0];
  console.log(`${run.status === 0 ? 'PASS' : 'FAIL'}  ${file}  ${summary}`);
  if (run.status !== 0) { failed += 1; console.log(lines.slice(-15).join('\n')); }
}
process.exit(failed ? 1 : 0);
