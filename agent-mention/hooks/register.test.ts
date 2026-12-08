import { expect, test } from 'claude-code/testing'
import { mentionedNames } from './register'

test('a mention resolves to the longest running name, spaces included, at a word boundary', async () => {
  const known = ['I', 'I FIX THE LOGIN BUG', 'docs-writer']
  expect(mentionedNames('send it to @@I FIX THE LOGIN BUG now', known)).toEqual(['I FIX THE LOGIN BUG'])
  expect(mentionedNames('ask @@i fix the other thing', known)).toEqual(['I'])
  expect(mentionedNames('ask @@Ian, and @@docs-writer.', known)).toEqual(['Ian', 'docs-writer'])
})
