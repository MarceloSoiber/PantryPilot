import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTokenBudget } from '../src/token-budget.js';

test('blocks at the daily token threshold and resets at midnight UTC', () => {
  let currentTime = Date.parse('2026-12-12T23:59:59.999Z');
  const budget = createTokenBudget(10, () => currentTime);
  budget.record(6);
  assert.equal(budget.isExceeded(), false);
  budget.record(4);
  assert.equal(budget.isExceeded(), true);
  currentTime = Date.parse('2026-12-13T00:00:00.000Z');
  assert.equal(budget.isExceeded(), false);
  budget.record(10);
  assert.equal(budget.isExceeded(), true);
});

test('record resets the day before recording and instances are independent', () => {
  let currentTime = Date.parse('2026-12-12T20:00:00Z');
  const first = createTokenBudget(10, () => currentTime);
  const second = createTokenBudget(10, () => currentTime);
  first.record(9);
  currentTime += 24 * 60 * 60 * 1000;
  first.record(1);
  assert.equal(first.isExceeded(), false);
  first.record(9);
  assert.equal(first.isExceeded(), true);
  assert.equal(second.isExceeded(), false);
});

test('validates limits and usage and safely saturates high totals', () => {
  for (const value of [0, -1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => createTokenBudget(value), RangeError);
  }
  const budget = createTokenBudget(Number.MAX_SAFE_INTEGER);
  for (const value of [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => budget.record(value), RangeError);
  }
  budget.record(Number.MAX_SAFE_INTEGER - 1);
  budget.record(10);
  assert.equal(budget.isExceeded(), true);
});
