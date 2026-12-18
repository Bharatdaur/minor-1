// Runs PostgreSQL and the Spring Boot backend on this computer only. Used by dev-local.mjs and check-stack.mjs.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const backend = fileURLToPath(new URL('../../backend', import.meta.url))
const windows = process.platform === 'win32'

function postgresFolder() {
  if (spawnSync('initdb', ['--version']).status === 0) return ''
  const root = 'C:/Program Files/PostgreSQL'
  const version = existsSync(root) ? readdirSync(root).filter((name) => existsSync(`${root}/${name}/bin/initdb.exe`)).sort((a, b) => b - a)[0] : undefined
  if (!version) throw new Error('PostgreSQL is not installed. Get it from https://www.postgresql.org/download/')
  return `${root}/${version}/bin/`
}

const newest = (path) => statSync(path).isDirectory()
  ? Math.max(0, ...readdirSync(path).map((name) => newest(join(path, name))))
  : statSync(path).mtimeMs

function buildBackend() {
  const jar = join(backend, 'target/backend-0.0.1-SNAPSHOT.jar')
  const changed = Math.max(newest(join(backend, 'src/main')), newest(join(backend, 'pom.xml')))
  if (existsSync(jar) && statSync(jar).mtimeMs > changed) return jar
  console.log('Building the backend. The first time also downloads its libraries.')
  const built = windows
    ? spawnSync('cmd', ['/c', 'mvnw.cmd', '-q', '-B', 'package', '-DskipTests'], { cwd: backend, stdio: 'inherit' })
    : spawnSync('./mvnw', ['-q', '-B', 'package', '-DskipTests'], { cwd: backend, stdio: 'inherit' })
  if (built.status !== 0) throw new Error('The backend did not build. See the messages above.')
  return jar
}

/** Starts everything and returns { api, stop }. The database listens only on this computer. */
export async function startStack({ folder, databasePort, apiPort, origin }) {
  const jar = buildBackend()
  const bin = postgresFolder()
  mkdirSync(folder, { recursive: true })
  const data = join(folder, 'postgres')
  if (!existsSync(join(data, 'PG_VERSION'))) {
    execFileSync(`${bin}initdb`, ['-D', data, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C'], { stdio: 'ignore' })
  }
  const api = `http://127.0.0.1:${apiPort}`
  if (await fetch(`${api}/health`).then(() => true, () => false)) throw new Error(`Port ${apiPort} is in use. EcoQuest may already be running in another window.`)
  // The database can still be up if the last window was closed without Ctrl+C.
  if (spawnSync(`${bin}pg_ctl`, ['-D', data, 'status'], { stdio: 'ignore' }).status !== 0) {
    execFileSync(`${bin}pg_ctl`, ['-D', data, '-l', join(folder, 'postgres.log'), '-o', `-p ${databasePort} -c listen_addresses=127.0.0.1`, '-w', 'start'], { stdio: 'ignore' })
  }
  const secretFile = join(folder, 'jwt-secret')
  if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(48).toString('base64'))

  const java = spawn('java', ['-Dnet.bytebuddy.experimental=true', '-jar', jar], {
    cwd: folder,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env, PORT: String(apiPort), DB_HOST: '127.0.0.1', DB_PORT: String(databasePort), DB_NAME: 'postgres', DB_USERNAME: 'postgres',
      DB_PASSWORD: 'local', DB_SSLMODE: 'disable', JWT_SECRET: readFileSync(secretFile, 'utf8'), SEED_DEMO_ACCOUNTS: 'true',
      COOKIE_SECURE: 'false', COOKIE_SAME_SITE: 'Lax', CORS_ALLOWED_ORIGIN_PATTERNS: origin,
    },
  })
  let log = ''
  const keep = (chunk) => { log = (log + chunk).slice(-20_000) }
  java.stdout.on('data', keep)
  java.stderr.on('data', keep)
  let exited = false
  java.on('exit', () => { exited = true })
  java.on('error', (error) => { exited = true; keep(error.message) })

  let stopped = false
  const stop = () => {
    if (stopped) return
    stopped = true
    java.kill()
    spawnSync(`${bin}pg_ctl`, ['-D', data, '-m', 'fast', '-w', 'stop'], { stdio: 'ignore' })
  }
  for (const end = Date.now() + 120_000; ;) {
    const up = await fetch(`${api}/health/db`).then((r) => r.ok, () => false)
    // The seeder runs just after the port opens, so also wait for a demo account.
    if (up && (await fetch(`${api}/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":"sm@test.com","password":"Test@1234"}' })).ok) break
    if (exited || Date.now() > end) {
      stop()
      throw new Error(`The backend did not start.\n${log.slice(-4000)}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  return { api, stop, log: () => log }
}
