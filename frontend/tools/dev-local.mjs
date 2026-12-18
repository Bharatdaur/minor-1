// npm run dev:local – the website, backend and database, all on this computer. Nothing here touches the live server.
import { fileURLToPath } from 'node:url'
import { startStack } from './stack.mjs'

const port = 5180
const stack = await startStack({
  folder: fileURLToPath(new URL('../../backend/.local', import.meta.url)),
  databasePort: 54330,
  apiPort: 8099,
  origin: `http://localhost:${port}`,
})
process.env.ECOQUEST_API = stack.api
const { createServer } = await import('vite')
const server = await createServer({ server: { port, strictPort: true } })
await server.listen()
console.log(`
  EcoQuest is running at http://localhost:${port}
  Log in as student@test.com, teacher@test.com or admin@test.com. The password for each is Test@1234
  Press Ctrl+C to stop. Your local data is kept in backend/.local
`)
const stop = async () => {
  await server.close()
  stack.stop()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
