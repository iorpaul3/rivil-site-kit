#!/usr/bin/env node
/**
 * `rivil add <bloc...>`: copiază în site paginile și componentele unui modul (programări, cazare, cariere...).
 * `rivil theme <nume>`: pune un aspect de pornire în `src/styles/theme.css`.
 * Fișierele copiate sunt ale site-ului: se schimbă liber. Unul care există deja nu se suprascrie fără `--force`.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BLOCKS = join(KIT, 'blocks')
const THEMES = join(KIT, 'themes')
const cwd = process.cwd()
const args = process.argv.slice(2)
const flags = new Set(args.filter((a) => a.startsWith('--')))
const [cmd, ...names] = args.filter((a) => !a.startsWith('--'))
const force = flags.has('--force')
const dry = flags.has('--dry-run')

const say = (s = '') => process.stdout.write(`${s}\n`)
const die = (s) => {
  process.stderr.write(`${s}\n`)
  process.exit(1)
}

const blockNames = () => readdirSync(BLOCKS).filter((n) => existsSync(join(BLOCKS, n, 'block.json'))).sort()
const meta = (name) => JSON.parse(readFileSync(join(BLOCKS, name, 'block.json'), 'utf8'))

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

/** Blocurile cerute plus cele de care depind, fiecare o dată, dependențele întâi. */
function withRequires(list) {
  const out = []
  const visit = (n) => {
    if (out.includes(n)) return
    if (!blockNames().includes(n)) die(`Nu există blocul „${n}”. Blocurile: ${blockNames().filter((x) => !meta(x).hidden).join(', ')}.`)
    for (const r of meta(n).requires ?? []) visit(r)
    out.push(n)
  }
  list.forEach(visit)
  return out
}

function copy(from, to, overwrite = force) {
  const rel = relative(cwd, to).split(sep).join('/')
  const had = existsSync(to)
  if (had && !overwrite) return { rel, state: 'skipped' }
  if (!dry) {
    mkdirSync(dirname(to), { recursive: true })
    writeFileSync(to, readFileSync(from))
  }
  return { rel, state: had ? 'replaced' : 'added' }
}

function needProject() {
  if (!existsSync(join(cwd, 'package.json')) || !existsSync(join(cwd, 'src'))) die('Rulează comanda în folderul site-ului (cel cu package.json și src/).')
}

if (!cmd || cmd === 'help' || flags.has('--help')) {
  say('rivil add <bloc...> [--force] [--dry-run]   adaugă paginile unui modul')
  say('rivil theme <nume> [--force]                pune un aspect de pornire')
  say('rivil list                                  blocurile și aspectele')
  process.exit(0)
}

if (cmd === 'list') {
  say('Blocuri:')
  for (const n of blockNames()) if (!meta(n).hidden) say(`  ${n.padEnd(12)} ${meta(n).title}`)
  say('Aspecte:')
  for (const f of readdirSync(THEMES).filter((f) => f.endsWith('.css'))) say(`  ${f.replace(/\.css$/, '')}`)
  process.exit(0)
}

if (cmd === 'add') {
  needProject()
  if (!names.length) die('Spune ce bloc: rivil add booking. Lista: rivil list.')
  const all = withRequires(names)
  const scopes = new Set()
  const pages = []
  const segments = {}
  for (const n of all) {
    const m = meta(n)
    const files = walk(join(BLOCKS, n, 'files'))
    for (const f of files) {
      const r = copy(f, join(cwd, relative(join(BLOCKS, n, 'files'), f)))
      say(`${r.state === 'skipped' ? 'există ' : r.state === 'replaced' ? 'înlocuit' : 'adăugat'} ${r.rel}`)
    }
    if (m.scope) scopes.add(m.scope)
    pages.push(...(m.pages ?? []))
    for (const [l, map] of Object.entries(m.segments ?? {})) Object.assign((segments[l] ??= {}), map)
  }
  say()
  if (dry) say('(nimic scris: --dry-run)')
  if (scopes.size) say(`Cheia de site are nevoie de: ${[...scopes].join(', ')} (ERP, Site, fișa site-ului, Chei).`)
  if (pages.length) say(`Pagini noi: ${pages.join(', ')}. Pune-le în meniu din ERP, Site, Meniuri.`)
  if (Object.keys(segments).length) say(`Adresele în alte limbi, în src/site.config.ts la segments: ${JSON.stringify(segments)}`)
  process.exit(0)
}

if (cmd === 'theme') {
  needProject()
  const name = names[0]
  const file = join(THEMES, `${name}.css`)
  if (!name || !existsSync(file)) die(`Aspectele: ${readdirSync(THEMES).map((f) => f.replace(/\.css$/, '')).join(', ')}.`)
  const to = join(cwd, 'src', 'styles', 'theme.css')
  const blank = existsSync(to) && !readFileSync(to, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim()
  const r = copy(file, to, blank)
  say(r.state === 'skipped' ? 'src/styles/theme.css există deja: --force îl înlocuiește.' : `${r.state === 'replaced' ? 'înlocuit' : 'adăugat'} ${r.rel}`)
  process.exit(0)
}

die(`Comandă necunoscută: ${cmd}. Vezi: rivil help`)
