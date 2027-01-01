import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const distDir = path.join(rootDir, 'dist')
const serverDir = path.join(rootDir, 'server')
const embedDistDir = path.join(serverDir, 'web', 'dist')

console.log('1/3 Building Vite PWA frontend...')
execSync('npm run build', { cwd: rootDir, stdio: 'inherit' })

console.log('2/3 Copying dist/ into server/web/dist/ for go:embed...')
fs.rmSync(embedDistDir, { recursive: true, force: true })
fs.mkdirSync(embedDistDir, { recursive: true })
fs.cpSync(distDir, embedDistDir, { recursive: true })

const isWin =
  (process.env.GOOS || process.platform) === 'win32' ||
  process.env.GOOS === 'windows'
const outName = isWin ? 'scales-and-squares.exe' : 'scales-and-squares'

console.log(`3/3 Compiling Go PocketBase executable (${outName})...`)
execSync(`go build -trimpath -ldflags="-s -w" -o ${outName} .`, {
  cwd: serverDir,
  stdio: 'inherit',
  env: { ...process.env, CGO_ENABLED: '0' },
})

console.log(`\n✓ Built embedded executable: server/${outName}`)
console.log(`  Run: ./server/${outName} serve --http=0.0.0.0:8090`)
