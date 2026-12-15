import { describe, expect, test, vi } from 'vitest'
import { onToast, showToast } from './toast'

describe('toast', () => {
  test('a listener hears the words shown', () => {
    const listener = vi.fn()
    const stop = onToast(listener)
    showToast('a')
    stop()
    expect(listener).toHaveBeenCalledOnce()
    expect(listener).toHaveBeenCalledWith('a')
  })

  test('a stopped listener hears nothing more', () => {
    const listener = vi.fn()
    const stop = onToast(listener)
    stop()
    showToast('a')
    expect(listener).not.toHaveBeenCalled()
  })

  test('two listeners each hear the words shown', () => {
    const first = vi.fn()
    const second = vi.fn()
    const stopFirst = onToast(first)
    const stopSecond = onToast(second)
    showToast('a')
    stopFirst()
    stopSecond()
    expect(first).toHaveBeenCalledOnce()
    expect(first).toHaveBeenCalledWith('a')
    expect(second).toHaveBeenCalledOnce()
    expect(second).toHaveBeenCalledWith('a')
  })
})
