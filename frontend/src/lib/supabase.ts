import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
function isPublicKey(value: string) {
  if (/^sb_publishable_[\w-]+$/.test(value)) return true
  // Legacy public keys are JWTs. Reject service-role keys before creating a browser client.
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(value)) return false
  try {
    return (
      JSON.parse(atob(value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'
    )
  } catch {
    return false
  }
}

function configuredClient() {
  if (!url || !key || !isPublicKey(key)) return null
  try {
    const endpoint = new URL(url)
    if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password)
      return null
    return createClient(endpoint.href, key)
  } catch (error) {
    if (error instanceof TypeError) return null
    throw error
  }
}

export const supabase = configuredClient()
