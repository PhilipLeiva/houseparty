// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Header from '../components/Header';
import { blur, lightTitle } from '../lib/titleLight';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('keeps the title as text, with its gradient, where there is no WebGL', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  render(<Header view="library" home="library" show={() => {}} plugins={[]} container />);
  const title = screen.getByRole('heading', { level: 1, name: 'HouseParty' });
  expect(title.querySelector('canvas')).toBeNull();
  expect(title.querySelector('[data-lit]')).toBeNull();
});

it('can be taken away when it never started', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const element = document.createElement('span');
  element.textContent = 'HouseParty';
  expect(lightTitle(element)).not.toThrow();
  expect(element.innerHTML).toBe('HouseParty');
});

it('blurs evenly to all sides and loses no light', () => {
  const side = 21;
  const dot = new Float32Array(side * side);
  dot[10 * side + 10] = 255;
  const soft = blur(dot, side, side, 2);
  expect(soft.reduce((sum, v) => sum + v, 0)).toBeCloseTo(255, 1);
  expect(soft[10 * side + 7]).toBeCloseTo(soft[10 * side + 13], 4);
  expect(soft[7 * side + 10]).toBeCloseTo(soft[10 * side + 13], 4);
  expect(soft[10 * side + 10]).toBeLessThan(255);
  expect(dot[10 * side + 10]).toBe(255);
});
