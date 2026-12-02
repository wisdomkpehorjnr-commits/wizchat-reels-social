import { test, expect } from 'bun:test';
import { mergeFeedResponse } from './feedMerge.ts';

test('a multi-photo post submitted during a feed fetch stays visible immediately', () => {
  const created = { id: 'new', createdAt: new Date(2000), imageUrls: ['one', 'two'] };
  expect(mergeFeedResponse([], [created], 1000)).toEqual([created]);
});

test('pending photo posts survive a background response without duplication', () => {
  const pending = { id: 'temp-new', createdAt: new Date(500), imageUrls: ['one', 'two'] };
  const saved = { id: 'saved', createdAt: new Date(500) };
  expect(mergeFeedResponse([saved], [pending, saved], 1000)).toEqual([pending, saved]);
});