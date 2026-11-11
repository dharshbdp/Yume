import { readdirSync } from 'fs';
import { join } from 'path';
import { spawnSync } from 'child_process';

const testDirs = ['tests/intelligence', 'tests/integration'];
const testFiles: string[] = [];

for (const dir of testDirs) {
  try {
    const files = readdirSync(dir).filter((f) => f.endsWith('.test.ts'));
    for (const f of files) {
      testFiles.push(join(dir, f));
    }
  } catch {}
}

console.log(`===============================================================`);
console.log(`🚀 EXECUTING ALL ${testFiles.length} AUTOMATED TEST SUITES`);
console.log(`===============================================================\n`);

let passedCount = 0;
let failedCount = 0;

for (const file of testFiles) {
  process.stdout.write(`Testing: ${file}... `);
  const result = spawnSync('npx.cmd', ['tsx', file], {
    encoding: 'utf-8',
    stdio: 'pipe',
    shell: true,
  });

  if (result.status === 0) {
    console.log('✅ PASSED');
    passedCount++;
  } else {
    console.log('❌ FAILED');
    console.error(result.stdout);
    console.error(result.stderr);
    failedCount++;
  }
}

console.log(`\n===============================================================`);
console.log(`SUMMARY: ${passedCount} SUITES PASSED | ${failedCount} FAILED | TOTAL: ${testFiles.length}`);
console.log(`===============================================================`);

if (failedCount > 0) {
  process.exit(1);
}
