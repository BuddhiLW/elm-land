import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import fc from 'fast-check'
import { trifecta } from './trifecta.js'
import { dropUnreadProperties, trimInlinedCss } from '../../src/advanced-build/critical-css.js'

const { parse } = createRequire(createRequire(import.meta.url).resolve('vite/package.json'))('postcss')

// ---- Promote: dropUnreadProperties --------------------------------------------

// A plainer version of the subject, to break in one way at a time
const plain = ({ passes = Infinity, names = /--[^\s:;,(){}<>"']+/g, removeEmpty = (node) => node.type === 'rule' }) => (css, restOfPage) => {
  let root = parse(css)
  for (let before = null; before !== root.toString() && passes > 0; passes--) {
    before = root.toString()
    let read = new Set(restOfPage.match(names))
    root.walkDecls(decl => (decl.value.match(names) || []).forEach(name => read.add(name)))
    root.walkAtRules(rule => rule.name !== 'property' && (rule.params.match(names) || []).forEach(name => read.add(name)))
    root.walkDecls(/^--/, decl => { if (!read.has(decl.prop)) decl.remove() })
    root.walkAtRules('property', rule => { if (!read.has(rule.params.trim())) rule.remove() })
    root.walk(node => { if (node.nodes && node.nodes.length === 0 && removeEmpty(node)) node.remove() })
  }
  return root.toString()
}

trifecta({
  name: 'dropUnreadProperties',
  subject: (css, restOfPage) => dropUnreadProperties(css, restOfPage, parse),
  cases: {
    'unread': [':root{--a:1px;--b:2px}p{margin:var(--a)}', ''],
    'nothing-to-drop': ['p{margin:0}', ''],
    'chain-nobody-reads': [':root{--a:1px;--b:var(--a);--c:var(--b)}p{margin:0}', ''],
    'chain-that-is-read': [':root{--a:1px;--b:var(--a)}p{margin:var(--b)}', ''],
    'fallbacks': [':root{--a:1px;--b:2px}p{margin:var( --a, 3px) var(--missing,var(--b))}', ''],
    'inline-style': [':root{--a:1px;--b:2px}', '<p style="margin: var(--a)">hi</p>'],
    'registrations': ['@property --a{syntax:"*";inherits:false}@property --b{syntax:"*";inherits:false}p{margin:var(--a)}', ''],
    'style-query': [':root{--theme:dark}@container style(--theme: dark){p{color:white}}', ''],
    'transition': ['@property --a{syntax:"<length>";inherits:false;initial-value:0px}p{transition:--a 1s}', ''],
    'not-ascii': [':root{--größe:1px;--gr:2px}p{margin:var(--größe)}', ''],
    'escaped': [':root{--größe:1px;--w-1\\.5:2px}p{margin:var(--gr\\f6 \\df e) var(--w-1\\.5)}', ''],
    'case-matters': [':root{--A:1px;--a:2px}p{margin:var(--a)}', ''],
    'empty-layer-keeps-its-place': ['@layer theme{:root{--a:1px}}@layer base{p{color:red}}@layer theme{p{color:blue}}', ''],
    'empty-media': ['@media print{@supports (color:red){:root{--a:1px}}}p{margin:0}', ''],
    'keyframes': ['@keyframes x{from{--a:0}to{--a:1}}p{animation:x 1s}', '']
  },
  property: {
    // Property i may read properties with a smaller number; the page reads some
    arbitrary: fc.array(fc.array(fc.nat(7), { maxLength: 3 }), { minLength: 1, maxLength: 8 })
      .chain(reads => fc.tuple(fc.constant(reads), fc.subarray(reads.map((_, i) => i))))
      .map(([reads, roots]) => [
        `:root{${reads.map((names, i) => `--p${i}:0 ${names.filter(n => n < i).map(n => `var(--p${n})`).join(' ')}`).join(';')}}` +
          roots.map(i => `p{margin:var(--p${i})}`).join(''),
        '',
        { reads, roots }
      ]),
    holds: ([, , { reads, roots }], output) => {
      let wanted = new Set()
      let visit = (i) => { wanted.add(i); reads[i].filter(n => n < i).forEach(visit) }
      roots.forEach(visit)
      let declared = [...output.matchAll(/--p(\d):/g)].map(([, n]) => Number(n))
      return declared.length === wanted.size && declared.every(n => wanted.has(n))
    }
  },
  mutants: {
    'ignores-the-page': (css) => dropUnreadProperties(css, '', parse),
    'one-pass': plain({ passes: 1 }),
    'var-only': plain({ names: /(?<=var\(\s*)--[^\s:;,(){}<>"']+/g }),
    'ascii-only': plain({ names: /--[\w-]+/g }),
    'removes-empty-layers': plain({ removeEmpty: () => true }),
    'keeps-everything': (css) => css,
    'drops-everything': (css) => { let root = parse(css); root.walkDecls(/^--/, decl => { decl.remove() }); return root.toString() }
  },
  sentinels: ['one-pass', 'keeps-everything', 'drops-everything']
})

// ---- Promote: trimInlinedCss --------------------------------------------------

test('trimInlinedCss trims only the <style> blocks that inlining added', () => {
  let own = '<style>:root{--mine:1px}</style>'
  let body = '<body><p style="margin:var(--a)">$&</p></body>'
  let inlined = '<style data-x>:root{--a:1px;--b:2px}p::after{content:"$&"}</style>'
  assert.equal(
    trimInlinedCss(own + inlined + body, own + body, parse),
    own + '<style data-x>:root{--a:1px}p::after{content:"$&"}</style>' + body
  )
  assert.equal(trimInlinedCss(own + body, own + body, parse), own + body)
})

test('trimInlinedCss keeps a property that only another <style> block or a script names', () => {
  let page = '<style>:root{--a:1px;--b:2px;--c:3px}</style><style>p{margin:var(--a)}</style><script>read("--b")</script>'
  assert.equal(
    trimInlinedCss(page, '<style>p{margin:var(--a)}</style><script>read("--b")</script>', parse),
    page.replace(';--c:3px', '')
  )
})
