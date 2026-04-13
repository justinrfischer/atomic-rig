import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mapDeploymentStatus, parseTableCount } from '../health.mjs'

test('mapDeploymentStatus: READY → green', () => {
  assert.equal(mapDeploymentStatus('READY'), 'green')
})

test('mapDeploymentStatus: ERROR → red', () => {
  assert.equal(mapDeploymentStatus('ERROR'), 'red')
})

test('mapDeploymentStatus: BUILDING → yellow', () => {
  assert.equal(mapDeploymentStatus('BUILDING'), 'yellow')
})

test('mapDeploymentStatus: QUEUED → yellow', () => {
  assert.equal(mapDeploymentStatus('QUEUED'), 'yellow')
})

test('mapDeploymentStatus: CANCELED → grey', () => {
  assert.equal(mapDeploymentStatus('CANCELED'), 'grey')
})

test('mapDeploymentStatus: undefined → grey', () => {
  assert.equal(mapDeploymentStatus(undefined), 'grey')
})

test('parseTableCount: parses Content-Range header', () => {
  assert.equal(parseTableCount('0-0/142'), 142)
})

test('parseTableCount: handles wildcard range (no rows returned)', () => {
  assert.equal(parseTableCount('*/0'), 0)
})

test('parseTableCount: handles null header', () => {
  assert.equal(parseTableCount(null), 0)
})

test('parseTableCount: handles malformed header', () => {
  assert.equal(parseTableCount('bad'), 0)
})
