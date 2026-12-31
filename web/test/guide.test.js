import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { PAGES, QUESTIONS, STEPS, findAnswers } from '../src/guide.js'
import { ROLES } from '../src/roles.js'

test('the guide knows every page and every marked button', () => {
  for (const page of ['home', 'case', 'item', 'cheat', 'setup', ...ROLES.map((r) => r.id)]) assert.ok(PAGES[page], page)
  const ui = new URL('../src/ui/', import.meta.url)
  const code = readdirSync(ui).map((f) => readFileSync(new URL(f, ui), 'utf8')).join('') + readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  for (const name of Object.keys(STEPS)) assert.ok(code.includes(`data-guide="${name}"`) || code.includes(`'${name}'`), `no button for ${name}`)
  for (const [, name] of code.matchAll(/data-guide="(\w+)"/g)) assert.ok(STEPS[name], `no text for ${name}`)
})

test('plain words find the right answer', () => {
  const first = (text) => findAnswers(text)[0]?.q
  assert.equal(first('how do i get my refund'), 'How do I get a refund?')
  assert.equal(first('cup is cracked'), 'The item came broken. What now?')
  assert.equal(first('password'), 'Where do I log in?')
  assert.equal(first('is it real money?'), 'Is this real money?')
  assert.equal(first('gas fees'), 'What does it cost to use?')
  assert.equal(findAnswers('zebra').length, 0)
  assert.equal(findAnswers('').length, QUESTIONS.length)
})
