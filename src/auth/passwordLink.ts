export type PasswordLink =
  | { kind: 'token'; type: 'invite' | 'recovery'; tokenHash: string }
  | { kind: 'session'; type: 'invite' | 'recovery'; accessToken: string; refreshToken: string }
  | { kind: 'invalid' }

export function readPasswordLink(search: string, hash: string): PasswordLink | null {
  const query = new URLSearchParams(search)
  const fragment = new URLSearchParams(hash.slice(1))
  if (query.has('error') || fragment.has('error')) return { kind: 'invalid' }

  if (query.has('token_hash')) {
    const type = query.get('type')
    const tokenHash = query.get('token_hash')
    return tokenHash && (type === 'invite' || type === 'recovery')
      ? { kind: 'token', type, tokenHash }
      : { kind: 'invalid' }
  }

  const type = fragment.get('type')
  if (type !== 'invite' && type !== 'recovery') return null
  const accessToken = fragment.get('access_token')
  const refreshToken = fragment.get('refresh_token')
  return accessToken && refreshToken
    ? { kind: 'session', type, accessToken, refreshToken }
    : { kind: 'invalid' }
}
