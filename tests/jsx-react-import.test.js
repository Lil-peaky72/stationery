// This project compiles JSX the classic way, so every .jsx file that contains JSX must import React.
// A missing import compiles fine but crashes in the browser with "React is not defined" (it broke the shop once).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

function jsxFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return jsxFiles(path);
    return path.endsWith('.jsx') ? [path] : [];
  });
}

test('every JSX file imports React', () => {
  const root = fileURLToPath(new URL('../src', import.meta.url));
  const files = jsxFiles(root);
  assert.ok(files.length > 10, 'expected to find the JSX files');
  const missing = files.filter((file) => {
    const code = readFileSync(file, 'utf8');
    const hasJsx = /<[A-Za-z][\w.]*[\s/>]|<>/.test(code);
    return hasJsx && !/import\s+(\*\s+as\s+)?React\b/.test(code);
  });
  assert.deepEqual(missing, [], 'JSX files without `import React from \'react\'`');
});
