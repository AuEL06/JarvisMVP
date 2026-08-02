import { describe, expect, it } from 'vitest'

describe('test environment', () => {
  it('provides an isolated jsdom document', () => {
    const element = document.createElement('div')
    element.textContent = 'J.A.R.V.I.S.'
    document.body.append(element)

    expect(document.body.textContent).toContain('J.A.R.V.I.S.')
  })
})
