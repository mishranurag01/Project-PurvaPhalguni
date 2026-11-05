/** Same assertions as npm test; serialize test files on memory-constrained hosts. */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts;
const files = scripts.test.split(' && ')[0].split(/\s+/).filter((arg: string) => /^src\/tests\/.+\.tsx?$/.test(arg));
if (!files.length) throw new Error('No application tests found');
function run(args: string[]) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', '--test', '--test-concurrency=1', ...args], { stdio: 'inherit', env: process.env });
  if (result.status !== 0) process.exit(result.status || 1);
}
run(files);
run(['src/tests/unifiedAdminSecurity.test.ts', 'src/tests/apiRateLimit.test.ts']);
run(['src/tests/firestoreRules.test.ts']);
