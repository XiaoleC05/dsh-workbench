import { test } from 'node:test'
import assert from 'node:assert/strict'
import { departure, entrancePlan, framePlan, nextTransition, spriteAction } from '../src/client/motion.js'

test('entering and leaving sprites use a visible travel pose', () => {
  assert.equal(spriteAction('terminal', 'enter'), 'terminal')
  assert.equal(spriteAction('wait', 'enter'), 'wait')
  assert.equal(spriteAction('preparing', undefined), 'think')
  assert.equal(spriteAction('read', undefined), 'read')
  assert.equal(spriteAction('read', 'leave'), 'work')
  assert.equal(spriteAction('read', 'cheer'), 'cheer')
  assert.equal(spriteAction('read', 'fail'), 'fail')
})

test('door travel offsets stay on the office pixel grid at each supported scale', () => {
  assert.deepEqual(entrancePlan(18, 40, 1), {
    offsetX: 151,
    offsetY: -35,
    duration: 900,
    steps: 38,
  })
  assert.deepEqual(entrancePlan(18, 40, 3), {
    offsetX: 453,
    offsetY: -105,
    duration: 900,
    steps: 114,
  })
})

test('completion poses continue into the exit route', () => {
  assert.equal(nextTransition('cheer'), 'leave')
  assert.equal(nextTransition('fail'), 'leave')
  assert.equal(nextTransition('leave'), null)
})

test('looping animation lands on its duplicate first frame', () => {
  const frame = framePlan({ frames: 4, fps: 6, loop: true }, 32, 3)
  assert.equal(frame.offset, -384)
  assert.equal(frame.timing, 'steps(4,end)')
  assert.equal(frame.duration, 4 / 6)
  assert.equal(frame.name, 'wp-frames-3-4-loop')
  assert.equal(frame.iterations, 'infinite')
})

test('one-shot animation steps through integer frame offsets and holds the last pose', () => {
  const frame = framePlan({ frames: 4, fps: 6, loop: false }, 32, 3)
  assert.equal(frame.offset, -288)
  assert.equal(frame.timing, 'steps(3,end)')
  assert.equal(frame.duration, 3 / 6)
  assert.equal(frame.animation, 'wp-frames-3-4-once 0.5s steps(3,end) 1 forwards')
  assert.equal(frame.fill, 'forwards')
})

test('reduced motion stops animation while retaining a static pose', () => {
  assert.equal(framePlan({ frames: 3, fps: 3, loop: true }, 32, 1, true).animation, 'none')
})

test('departure uses terminal outcomes when projection timing arrives late', () => {
  const previous = { activity: { since: null } }
  assert.equal(departure(previous, { since: 100, ended: 'done' }), 'cheer')
  assert.equal(departure(previous, { since: 100, ended: 'failed' }), 'fail')
  assert.equal(departure(previous, { since: 100, ended: 'cancelled' }), 'leave')
})
