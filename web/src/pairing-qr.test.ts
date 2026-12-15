import { describe, expect, test } from 'vitest'
import { pairingQrText } from './api'

describe('pairing QR for the phone', () => {
  test('carries the server, the one-time code and the locked board header; nothing else', () => {
    const t = pairingQrText('https://board.example.org/', '123456', new Uint8Array([1, 2, 255]))
    expect(JSON.parse(t)).toEqual({ prfc: 1, server: 'https://board.example.org', code: '123456', header: 'AQL/' })
  })
  test('refuses a server that is not http(s)', () => {
    expect(() => pairingQrText('javascript:alert(1)', '1', new Uint8Array([1]))).toThrow()
  })
})
