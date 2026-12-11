import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { storedList } from './storedList';

const isString = (value: unknown): value is string => typeof value === 'string';
const make = () => storedList({ storageKey: 'test:list', limit: 3, isValid: isString, keyOf: (s) => s });

describe('a stored list', () => {
  beforeEach(() => localStorage.clear());

  it('is one list, wherever it is shown', () => {
    const list = make();
    const here = renderHook(() => list.use());
    const there = renderHook(() => list.use());
    act(() => list.add('a'));
    act(() => list.add('b'));
    expect(here.result.current).toEqual(['b', 'a']);
    expect(there.result.current).toEqual(['b', 'a']);
  });

  it('keeps the newest, once each', () => {
    const list = make();
    ['a', 'b', 'c', 'a', 'd'].forEach(list.add);
    expect(renderHook(() => list.use()).result.current).toEqual(['d', 'a', 'c']);
    list.remove('a');
    expect(JSON.parse(localStorage.getItem('test:list')!)).toEqual(['d', 'c']);
  });

  it('builds on what another tab saved', () => {
    const list = make();
    list.add('mine');
    localStorage.setItem('test:list', JSON.stringify(['theirs']));
    list.add('mine too');
    expect(JSON.parse(localStorage.getItem('test:list')!)).toEqual(['mine too', 'theirs']);
  });

  it('leaves out what it cannot read', () => {
    localStorage.setItem('test:list', JSON.stringify(['ok', 1, null]));
    expect(renderHook(() => make().use()).result.current).toEqual(['ok']);
    localStorage.setItem('test:list', '{nope');
    expect(renderHook(() => make().use()).result.current).toEqual([]);
  });
});
