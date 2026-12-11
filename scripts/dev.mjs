// `npm run dev` from the root folder.
//  1. Backend: creates backend\venv and installs requirements.txt when the venv
//     is missing or requirements.txt changed since the last install.
//  2. Frontend: runs `npm install` when node_modules is missing or
//     package.json changed since the last install.
//  3. Starts the app (`npm run dev` in frontend), which starts the backend.
import { spawnSync, spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const backend = join(root, 'backend')
const frontend = join(root, 'frontend')
const isWin = process.platform === 'win32'

// Commands found on PATH (npm, py) need a shell on Windows (npm is npm.cmd);
// full paths (the venv's python.exe) must not go through one, because the
// project folder's path contains spaces.
const viaShell = (cmd) => isWin && !cmd.includes('\\') && !cmd.includes('/')

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: viaShell(cmd) })
  return result.status === 0
}

function fail(message) {
  console.error(`\n[dev] ${message}`)
  process.exit(1)
}

/** True when `file` changed since `stamp` was written (or no stamp yet). */
function changedSince(file, stamp) {
  return !existsSync(stamp) || readFileSync(stamp, 'utf8') !== readFileSync(file, 'utf8')
}

// ---------- 1. Backend ----------
const venvPython = isWin ? join(backend, 'venv', 'Scripts', 'python.exe') : join(backend, 'venv', 'bin', 'python')
if (!existsSync(venvPython)) {
  console.log('[dev] Creating the backend Python environment (first run only)...')
  const pythons = isWin ? [['py', ['-3']], ['python', []]] : [['python3', []], ['python', []]]
  const ok = pythons.some(([cmd, pre]) => run(cmd, [...pre, '-m', 'venv', 'venv'], backend))
  if (!ok || !existsSync(venvPython)) fail('Could not create backend\\venv. Install Python 3 from python.org and try again.')
}
const requirements = join(backend, 'requirements.txt')
const reqStamp = join(backend, 'venv', '.installed-requirements.txt')
if (changedSince(requirements, reqStamp)) {
  console.log('[dev] Installing backend packages...')
  if (!run(venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', 'requirements.txt'], backend)) {
    fail('pip install failed (see above).')
  }
  writeFileSync(reqStamp, readFileSync(requirements, 'utf8'))
}

// ---------- 2. Frontend ----------
const pkg = join(frontend, 'package.json')
const pkgStamp = join(frontend, 'node_modules', '.installed-package.json')
if (!existsSync(join(frontend, 'node_modules')) || changedSince(pkg, pkgStamp)) {
  console.log('[dev] Installing frontend packages...')
  if (!run('npm', ['install', '--no-fund', '--no-audit'], frontend)) fail('npm install failed (see above).')
  writeFileSync(pkgStamp, readFileSync(pkg, 'utf8'))
}

// ---------- 3. Start ----------
console.log('[dev] Starting the app (it starts the backend on http://127.0.0.1:8000)...')
const app = spawn('npm', ['run', 'dev'], { cwd: frontend, stdio: 'inherit', shell: isWin })
app.on('exit', (code) => process.exit(code ?? 0))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.kill(signal))
