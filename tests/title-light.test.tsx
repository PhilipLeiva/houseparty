// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import Header from '../components/Header';
import TitleSettings from '../components/TitleSettings';
import { blur } from '../lib/titleLight';
import { DEFAULT_TITLE_LOOK, TITLE_PRESETS } from '../lib/titleLook';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('keeps the title as text, with its gradient, where there is no WebGL', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  render(<Header view="library" home="library" show={() => {}} plugins={[]} container title={DEFAULT_TITLE_LOOK} />);
  const title = screen.getByRole('heading', { level: 1, name: 'HouseParty' });
  expect(title.querySelector('canvas')).toBeNull();
  expect(title.querySelector('[data-lit]')).toBeNull();
});

it('is changed in Settings, and can be put back', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const seen = vi.fn();
  const Settings = () => {
    const [look, setLook] = useState(DEFAULT_TITLE_LOOK);
    seen(look);
    return <TitleSettings look={look} onChange={setLook} />;
  };
  render(<Settings />);
  const back = () => screen.queryByRole('button', { name: 'Back to the original title' });
  expect(back()).toBeNull();
  expect(screen.getByRole('button', { name: 'Moonlight' }).getAttribute('aria-pressed')).toBe('true');

  await userEvent.click(screen.getByRole('button', { name: 'Ocean' }));
  fireEvent.change(screen.getByRole('slider', { name: 'Glow' }), { target: { value: '80' } });
  fireEvent.change(screen.getByLabelText('Second color'), { target: { value: '#112233' } });
  const { colors: ocean, effects } = TITLE_PRESETS.find((p) => p.name === 'Ocean')!;
  expect(seen).toHaveBeenLastCalledWith({ ...DEFAULT_TITLE_LOOK, ...effects, glow: 80, colors: [ocean[0], '#112233', ocean[2], ocean[3]] });
  expect(screen.queryByRole('button', { pressed: true })).toBeNull();

  await userEvent.click(screen.getByRole('switch', { name: /Light effects/ }));
  expect(screen.queryByRole('slider')).toBeNull();
  await userEvent.click(back()!);
  expect(seen).toHaveBeenLastCalledWith(DEFAULT_TITLE_LOOK);
  expect(screen.getAllByRole('slider')).toHaveLength(5);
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
