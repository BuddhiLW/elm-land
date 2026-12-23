// Drops the custom properties the inlined critical CSS declares but nothing on
// the page reads (pure). A design system declares every color and size it knows
// on :root, and Beasties keeps such a rule whole.
//
//   Port      Parse   (css) => postcss Root
//   Promote   dropUnreadProperties, trimInlinedCss

/**
 * @typedef {(css: string) => any} Parse
 */

const dashedName = /--(?:[\w-]|[^\x00-\x7F]|\\[0-9a-f]{1,6}\s?|\\[^\n])*/gi

// "--gr\f6 \df e" and "--größe" are the same name
const unescapeName = (name) => name.replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi, (_, hex, char) => {
  if (!hex) return char
  let code = parseInt(hex, 16)
  return code === 0 || code > 0x10FFFF ? '\uFFFD' : String.fromCodePoint(code)
})

const namesIn = (text) => (text.match(dashedName) || []).map(unescapeName)

const isRegistration = (node) => node.type === 'atrule' && node.name.toLowerCase() === 'property'

const isInKeyframes = (node) =>
  !!node.parent && node.parent.type === 'atrule' && /keyframes$/i.test(node.parent.name)

// An empty @layer still decides the order of the layers, and an animation of
// empty @keyframes still fires its events, so both stay
const isPointlessWhenEmpty = (node) =>
  node.type === 'rule'
    ? !isInKeyframes(node)
    : node.type === 'atrule' && /^(media|supports|container)$/i.test(node.name)

const removeWithEmptyParents = (node) => {
  let parent = node.parent
  node.remove()
  if (parent && parent.nodes && parent.nodes.length === 0 && isPointlessWhenEmpty(parent)) {
    removeWithEmptyParents(parent)
  }
}

/**
 * The CSS without the custom properties, and their @property rules, that
 * neither this CSS nor the rest of the page names. A name counts wherever it
 * appears except where it is declared, so var(), style() queries and
 * transitions of a property all keep it. Repeats until nothing changes: a
 * declaration that goes may have been the only reader of another one.
 *
 * @param {string} css
 * @param {string} restOfPage
 * @param {Parse} parse
 * @returns {string}
 */
export const dropUnreadProperties = (css, restOfPage, parse) => {
  let root = parse(css)
  let named = namesIn(restOfPage)
  for (let changed = true; changed;) {
    let read = new Set(named)
    root.walk(node => {
      if (node.type === 'decl') namesIn(node.value).forEach(name => read.add(name))
      if (node.type === 'atrule' && !isRegistration(node)) namesIn(node.params).forEach(name => read.add(name))
    })
    let unread = []
    root.walk(node => {
      let name = node.type === 'decl' ? node.prop : isRegistration(node) ? node.params.trim() : ''
      if (name.startsWith('--') && !read.has(unescapeName(name))) unread.push(node)
    })
    unread.forEach(removeWithEmptyParents)
    changed = unread.length > 0
  }
  return root.toString()
}

const styleTag = /(<style[^>]*>)([\s\S]*?)(<\/style>)/gi

/**
 * Trims the <style> blocks that inlining added to a page. A block the page
 * already had is left alone: no stylesheet brings its properties back later.
 *
 * @param {string} html    the page with its critical CSS inlined
 * @param {string} before  the same page before that
 * @param {Parse} parse
 * @returns {string}
 */
export const trimInlinedCss = (html, before, parse) => {
  let own = new Set([...before.matchAll(styleTag)].map(([, , css]) => css))
  return html.replace(styleTag, (tag, open, css, close, offset) =>
    own.has(css)
      ? tag
      : open + dropUnreadProperties(css, html.slice(0, offset) + html.slice(offset + tag.length), parse) + close)
}
