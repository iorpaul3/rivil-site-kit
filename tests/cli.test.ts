import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const BIN = join(import.meta.dirname, '..', 'bin', 'rivil.mjs')
const dirs: string[] = []

function project() {
  const d = mkdtempSync(join(tmpdir(), 'rivil-cli-'))
  dirs.push(d)
  writeFileSync(join(d, 'package.json'), '{}')
  mkdirSync(join(d, 'src'))
  return d
}
const run = (cwd: string, ...args: string[]) => execFileSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' })
const fail = (cwd: string, ...args: string[]) => {
  try {
    run(cwd, ...args)
  } catch (e) {
    return String((e as { stderr: string }).stderr)
  }
  throw new Error('comanda trebuia să pice')
}

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('rivil add', () => {
  it('copiază blocul și componentele comune, apoi spune ce mai trebuie făcut în ERP', () => {
    const d = project()
    const out = run(d, 'add', 'booking')
    expect(existsSync(join(d, 'src/pages/programare.astro'))).toBe(true)
    expect(existsSync(join(d, 'src/components/rivil/BookingForm.tsx'))).toBe(true)
    expect(existsSync(join(d, 'src/components/rivil/ui.tsx'))).toBe(true)
    expect(out).toContain('site:booking')
    expect(out).toContain('/programare')
    expect(out).toContain('"programare":"booking"')
  })

  it('nu suprascrie ce a schimbat omul, decât cu --force', () => {
    const d = project()
    run(d, 'add', 'reviews')
    const file = join(d, 'src/pages/recenzii.astro')
    writeFileSync(file, 'al meu')
    expect(run(d, 'add', 'reviews')).toContain('există  src/pages/recenzii.astro')
    expect(readFileSync(file, 'utf8')).toBe('al meu')
    run(d, 'add', 'reviews', '--force')
    expect(readFileSync(file, 'utf8')).not.toBe('al meu')
  })

  it('--dry-run nu scrie nimic', () => {
    const d = project()
    run(d, 'add', 'events', '--dry-run')
    expect(readdirSync(join(d, 'src'))).toEqual([])
  })

  it('un bloc necunoscut sau un folder fără site dau eroare', () => {
    expect(fail(project(), 'add', 'nimic')).toContain('Nu există blocul')
    const empty = mkdtempSync(join(tmpdir(), 'rivil-cli-'))
    dirs.push(empty)
    expect(fail(empty, 'add', 'booking')).toContain('folderul site-ului')
  })

  it('aspectul merge în src/styles/theme.css', () => {
    const d = project()
    run(d, 'theme', 'cabana')
    expect(readFileSync(join(d, 'src/styles/theme.css'), 'utf8')).toContain('--accent: #a8571f')
    expect(run(d, 'theme', 'aer')).toContain('--force')
    expect(fail(d, 'theme', 'nimic')).toContain('cabana')
  })

  it('aspectul gol al starterului se înlocuiește fără --force', () => {
    const d = project()
    mkdirSync(join(d, 'src/styles'), { recursive: true })
    writeFileSync(join(d, 'src/styles/theme.css'), '/* gol */\n')
    run(d, 'theme', 'aer')
    expect(readFileSync(join(d, 'src/styles/theme.css'), 'utf8')).toContain('--accent')
  })

  it('fiecare bloc are fișiere și o descriere', () => {
    const root = join(import.meta.dirname, '..', 'blocks')
    for (const b of readdirSync(root)) {
      expect(JSON.parse(readFileSync(join(root, b, 'block.json'), 'utf8')).title, b).toBeTruthy()
      expect(statSync(join(root, b, 'files')).isDirectory(), b).toBe(true)
    }
  })
})
