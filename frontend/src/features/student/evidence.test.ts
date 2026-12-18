import { expect, test } from 'vitest'
import { evidenceProblem, MAX_EVIDENCE, webLink } from './evidence'

test.each(['https://example.com/a.jpg', 'http://x.in', 'I packed lunch in a steel tiffin.', 'Note: we planted 3 trees'])('%s can be sent', (text) => {
  expect(evidenceProblem(text)).toBeNull()
})

test.each(['', '   ', 'www.example.com/a.jpg', 'javascript:alert(1)', 'https://', 'a'.repeat(MAX_EVIDENCE + 1)])('%s is stopped', (text) => {
  expect(evidenceProblem(text)).not.toBeNull()
})

test('only web links count as links', () => {
  expect(webLink(' https://example.com/a ')?.hostname).toBe('example.com')
  expect(webLink('javascript:alert(1)')).toBeNull()
  expect(webLink('planted a tree')).toBeNull()
})
