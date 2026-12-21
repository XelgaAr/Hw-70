import { spawnSync } from 'node:child_process'

for (const args of [[], ['--mode', 'demo']]) {
  const result = spawnSync(process.execPath,
    ['--max-old-space-size=384', 'node_modules/vite/bin/vite.js', 'build', ...args], { stdio: 'inherit' })
  if (result.status !== 0)
    process.exit(result.status ?? 1)
}
