#!/usr/bin/env node
/**
 * `rivil add <block...>`: copies a module's pages and components into the site (booking, stay, careers...).
 * `rivil theme <name>`: puts a starting theme in `src/styles/theme.css`.
 * Copied files belong to the site and can be changed freely. An existing file is not overwritten without `--force`.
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

/** The requested blocks plus their dependencies, each once, dependencies first. */
function withRequires(list) {
  const out = []
  const visit = (n) => {
    if (out.includes(n)) return
    if (!blockNames().includes(n)) die(`No block named "${n}". Blocks: ${blockNames().filter((x) => !meta(x).hidden).join(', ')}.`)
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
  if (!existsSync(join(cwd, 'package.json')) || !existsSync(join(cwd, 'src'))) die('Run the command in the site folder (the one with package.json and src/).')
}

if (!cmd || cmd === 'help' || flags.has('--help')) {
  say("rivil add <block...> [--force] [--dry-run] adds a module's pages")
  say('rivil theme <name> [--force]               puts a starting theme')
  say('rivil list                                 blocks and themes')
  process.exit(0)
}

if (cmd === 'list') {
  say('Blocks:')
  for (const n of blockNames()) if (!meta(n).hidden) say(`  ${n.padEnd(12)} ${meta(n).title}`)
  say('Themes:')
  for (const f of readdirSync(THEMES).filter((f) => f.endsWith('.css'))) say(`  ${f.replace(/\.css$/, '')}`)
  process.exit(0)
}

if (cmd === 'add') {
  needProject()
  if (!names.length) die('Name a block: rivil add booking. The list: rivil list.')
  const all = withRequires(names)
  const scopes = new Set()
  const pages = []
  const segments = {}
  for (const n of all) {
    const m = meta(n)
    const files = walk(join(BLOCKS, n, 'files'))
    for (const f of files) {
      const r = copy(f, join(cwd, relative(join(BLOCKS, n, 'files'), f)))
      say(`${r.state === 'skipped' ? 'exists  ' : r.state === 'replaced' ? 'replaced' : 'added   '} ${r.rel}`)
    }
    if (m.scope) scopes.add(m.scope)
    pages.push(...(m.pages ?? []))
    for (const [l, map] of Object.entries(m.segments ?? {})) Object.assign((segments[l] ??= {}), map)
  }
  say()
  if (dry) say('(nothing written: --dry-run)')
  if (scopes.size) say(`The site key needs: ${[...scopes].join(', ')} (ERP, Site, the site's page, Keys).`)
  if (pages.length) say(`New pages: ${pages.join(', ')}. Add them to a menu in ERP, Site, Menus.`)
  if (Object.keys(segments).length) say(`URLs in other languages, in src/site.config.ts under segments: ${JSON.stringify(segments)}`)
  process.exit(0)
}

if (cmd === 'theme') {
  needProject()
  const name = names[0]
  const file = join(THEMES, `${name}.css`)
  if (!name || !existsSync(file)) die(`Themes: ${readdirSync(THEMES).map((f) => f.replace(/\.css$/, '')).join(', ')}.`)
  const to = join(cwd, 'src', 'styles', 'theme.css')
  const blank = existsSync(to) && !readFileSync(to, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim()
  const r = copy(file, to, blank)
  say(r.state === 'skipped' ? 'src/styles/theme.css already exists: --force replaces it.' : `${r.state} ${r.rel}`)
  process.exit(0)
}

die(`Unknown command: ${cmd}. See: rivil help`)
