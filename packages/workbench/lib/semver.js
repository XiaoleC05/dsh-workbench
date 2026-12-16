/** Parse v-prefixed or bare semver; build metadata is ignored. */
export function parseVersion(input) {
  if (typeof input !== 'string') return null
  const m = /^\s*v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?\s*$/.exec(input)
  if (!m) return null
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), prerelease: m[4] ? m[4].split('.') : [] }
}

export function compareVersions(a, b) {
  const pa = typeof a === "string" ? parseVersion(a) : a
  const pb = typeof b === "string" ? parseVersion(b) : b
  if (!pa || !pb) return null
  for (const key of ["major", "minor", "patch"]) {
    if (pa[key] !== pb[key]) return pa[key] > pb[key] ? 1 : -1
  }
  const preA = pa.prerelease, preB = pb.prerelease
  if (preA.length === 0 && preB.length === 0) return 0
  if (preA.length === 0) return 1
  if (preB.length === 0) return -1
  for (let i = 0; i < Math.max(preA.length, preB.length); i++) {
    const x = preA[i], y = preB[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    if (x === y) continue
    const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y)
    if (nx && ny) return Number(x) > Number(y) ? 1 : -1
    if (nx) return -1
    if (ny) return 1
    return x > y ? 1 : -1
  }
  return 0
}

export function isNewer(candidate, installed) {
  const c = compareVersions(candidate, installed)
  return c !== null && c > 0
}
