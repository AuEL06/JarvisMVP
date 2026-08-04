import { cleanup } from '@testing-library/react'
import { afterEach, test } from 'vitest'

Object.assign(globalThis, { __jarvisVitestTest: test })

afterEach(() => {
  cleanup()
})
