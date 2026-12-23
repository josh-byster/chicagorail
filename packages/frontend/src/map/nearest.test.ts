import { expect, it } from 'vitest';
import { nearest } from './nearest';

const dots = [
  { id: 'a', x: 0, y: 0 },
  { id: 'b', x: 20, y: 0 },
];

it('catches the closest dot from outside it, and nothing from too far', () => {
  expect(nearest({ x: 8, y: 6 }, dots, 16)?.id).toBe('a');
  expect(nearest({ x: 12, y: 0 }, dots, 16)?.id).toBe('b');
  expect(nearest({ x: 0, y: 17 }, dots, 16)).toBeNull();
});
