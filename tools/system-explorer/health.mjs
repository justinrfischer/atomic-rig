/** Map a Vercel deployment state string to a traffic-light status. */
export function mapDeploymentStatus(state) {
  if (state === 'READY')                          return 'green'
  if (state === 'ERROR')                          return 'red'
  if (state === 'BUILDING' || state === 'QUEUED') return 'yellow'
  return 'grey'
}

/**
 * Parse a PostgREST Content-Range header like "0-0/142" or wildcard range.
 * Returns the total row count as a number.
 */
export function parseTableCount(header) {
  if (!header) return 0
  const total = header.split('/')[1]
  const n = parseInt(total, 10)
  return isNaN(n) ? 0 : n
}

/**
 * Fetch live health data from Vercel and Supabase.
 * Returns:
 * {
 *   vercel:   { status: 'green'|'yellow'|'red'|'grey', lastDeployStateState: string|null },
 *   supabase: { status: 'green'|'yellow'|'red'|'grey', tables: { [name]: number } }
 * }
 */
export async function fetchHealth(env) {
  return {
    vercel: await fetchVercelHealth(env),
    supabase: await fetchSupabaseHealth(env),
  }
}

async function fetchVercelHealth(env) {
  const { VERCEL_TOKEN, VERCEL_PROJECT_ID } = env

  if (!VERCEL_TOKEN || !VERCEL_PROJECT_ID) {
    return { status: 'grey', lastDeployState: null, note: 'VERCEL_TOKEN or VERCEL_PROJECT_ID missing' }
  }

  try {
    const res = await fetch(
      `https://api.vercel.com/v6/deployments?projectId=${VERCEL_PROJECT_ID}&limit=1&target=production`,
      { headers: { Authorization: `Bearer ${VERCEL_TOKEN}` } }
    )
    if (!res.ok) return { status: 'red', lastDeployState: null, note: `Vercel API ${res.status}` }

    const { deployments } = await res.json()
    const last = deployments?.[0]
    return {
      status: mapDeploymentStatus(last?.state),
      lastDeployState: last?.state ?? null,
    }
  } catch (err) {
    return { status: 'red', lastDeployState: null, note: err.message }
  }
}

const TRACKED_TABLES = ['avatars', 'bits', 'bit_collections', 'beta_signups', 'user_credits']

async function fetchSupabaseHealth(env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    return { status: 'grey', tables: {}, note: 'NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing' }
  }

  const tables = {}
  try {
    for (const table of TRACKED_TABLES) {
      const res = await fetch(`${url}/rest/v1/${table}?select=count`, {
        headers: {
          Authorization: `Bearer ${key}`,
          apikey: key,
          Prefer: 'count=exact',
          Range: '0-0',
        },
      })
      if (!res.ok) {
        tables[table] = -1
        continue
      }
      tables[table] = parseTableCount(res.headers.get('content-range'))
    }

    const anyError = Object.values(tables).some(v => v === -1)
    return { status: anyError ? 'yellow' : 'green', tables }
  } catch (err) {
    return { status: 'red', tables, note: err.message }
  }
}
