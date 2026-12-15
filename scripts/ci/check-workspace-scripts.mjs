// Fails when a workspace package lacks a script that CI runs with `pnpm -r`.
// `pnpm -r <script>` silently skips packages without it, so a missing `test`
// would leave that package untested while CI stays green.
//
// Usage: node scripts/ci/check-workspace-scripts.mjs [repo-root]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REQUIRED_SCRIPTS = ['type-check', 'test', 'build']

/**
 * Folders from the `packages:` list of pnpm-workspace.yaml. Only `<dir>/*`
 * entries are supported; anything else throws, so a new kind of pattern
 * cannot slip past this check unnoticed.
 */
export function workspaceDirs(workspaceYaml) {
  // Drop comments first: a comment line must not end the list early.
  const yaml = workspaceYaml.replace(/^[ \t]*#.*$\n?/gm, '').replace(/[ \t]+#.*$/gm, '')
  // Blank lines inside the list are valid YAML and must not end it either.
  const list = yaml.match(/^packages:\s*\n((?:[ \t]*\n|[ \t]+-[^\n]*\n?)+)/m)
  if (!list) throw new Error('pnpm-workspace.yaml has no packages list')
  return [...list[1].matchAll(/^[ \t]+-[ \t]*(.+?)[ \t]*$/gm)].map(([, raw]) => {
    const pattern = raw.replace(/^(['"])(.*)\1$/, '$2')
    const dir = pattern.match(/^([A-Za-z0-9._-]+)\/\*$/)?.[1]
    if (!dir) throw new Error(`unsupported workspace pattern "${pattern}" (expected "<dir>/*")`)
    return dir
  })
}

/**
 * Package folders (hidden ones skipped) in the given workspace folders: their
 * package.json, or null when it is missing (pnpm would ignore such a folder,
 * so it is reported).
 */
function readPackageFolders(root, dirs) {
  return dirs.flatMap((dir) => {
    const parent = join(root, dir)
    if (!existsSync(parent)) return []
    return readdirSync(parent, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => {
        const folder = `${dir}/${entry.name}`
        const manifest = join(parent, entry.name, 'package.json')
        return { folder, pkg: existsSync(manifest) ? readManifest(manifest, folder) : null }
      })
  })
}

function readManifest(path, folder) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`${folder}/package.json is not valid JSON: ${error.message}`, { cause: error })
  }
}

/** "<package>: <script>" for every required script a package does not define. */
export function missingScripts(packages, required = REQUIRED_SCRIPTS) {
  return packages.flatMap((pkg) =>
    required.filter((script) => !pkg.scripts?.[script]).map((script) => `${pkg.name}: ${script}`)
  )
}

/** Checks the workspace at `root`: how many packages, and which manifests or scripts are missing. */
export function checkWorkspace(root) {
  const dirs = workspaceDirs(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8'))
  const folders = readPackageFolders(root, dirs)
  // A manifest without "name" is reported by its folder.
  const packages = folders.flatMap(({ folder, pkg }) => (pkg ? [{ name: folder, ...pkg }] : []))
  const withoutManifest = folders
    .filter(({ pkg }) => !pkg)
    .map(({ folder }) => `${folder}: package.json`)
  return { count: packages.length, missing: [...withoutManifest, ...missingScripts(packages)] }
}

// import.meta.main also holds when the script is run through a symlink.
if (import.meta.main) {
  const root = resolve(process.argv[2] ?? fileURLToPath(new URL('../..', import.meta.url)))
  const { count, missing } = checkWorkspace(root)
  if (missing.length > 0) {
    console.error(`Workspace packages with missing files or scripts:\n  ${missing.join('\n  ')}`)
    process.exit(1)
  }
  console.log(`All ${count} workspace packages define: ${REQUIRED_SCRIPTS.join(', ')}.`)
}
