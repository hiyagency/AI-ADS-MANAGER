import { describe, expect, it } from 'vitest'
import { readPasswordLink } from './passwordLink'

describe('password links', () => {
  it('recognizes Supabase invite and recovery session fragments', () => {
    for (const type of ['invite', 'recovery']) {
      expect(readPasswordLink('', `#type=${type}&access_token=access&refresh_token=refresh`))
        .toEqual({ kind: 'session', type, accessToken: 'access', refreshToken: 'refresh' })
    }
  })

  it('accepts confirmation token links only for invitation or recovery', () => {
    expect(readPasswordLink('?type=invite&token_hash=token', '')).toEqual({ kind: 'token', type: 'invite', tokenHash: 'token' })
    expect(readPasswordLink('?type=signup&token_hash=token', '')).toEqual({ kind: 'invalid' })
  })

  it('handles expired and incomplete links without using an existing session', () => {
    expect(readPasswordLink('', '#error=access_denied&error_code=otp_expired')).toEqual({ kind: 'invalid' })
    expect(readPasswordLink('', '#type=recovery&access_token=access')).toEqual({ kind: 'invalid' })
    expect(readPasswordLink('', '')).toBeNull()
  })
})
