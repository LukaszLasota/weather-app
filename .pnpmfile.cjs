// better-auth lists adapters for other frameworks and its own CLI as optional
// peers. This workspace has some of them for other reasons, so pnpm would
// link them to the API and `pnpm deploy --prod` would ship vitest, react, vue
// and three esbuilds to the server (112 MB becomes 260 MB). `overrides` with
// '-' does not remove peers, so they are dropped here.
const KEEP = new Set(['drizzle-orm', 'mysql2'])

function readPackage(pkg) {
  if (pkg.name === 'better-auth') {
    for (const field of ['peerDependencies', 'peerDependenciesMeta']) {
      for (const name of Object.keys(pkg[field] ?? {})) {
        if (!KEEP.has(name)) delete pkg[field][name]
      }
    }
  }
  return pkg
}

module.exports = { hooks: { readPackage } }
