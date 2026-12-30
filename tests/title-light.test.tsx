// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import Header from '../components/Header';
import TitleSettings from '../components/TitleSettings';
import { blur, moveBand, type Band } from '../lib/titleLight';
import { DEFAULT_TITLE_LOOK, TITLE_PRESETS } from '../lib/titleLook';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('keeps the title as text, with its gradient, where there is no WebGL', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  render(<Header view="library" home="library" show={() => {}} plugins={[]} standalone={false} title={DEFAULT_TITLE_LOOK} />);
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

  await userEvent.click(screen.getByRole('switch', { name: /Shimmer on hover or tap/ }));
  expect(seen.mock.lastCall![0].shimmerOnHover).toBe(false);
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

it('has the shimmer follow the mouse, then cross to the end and go out', () => {
  const out: Band = { at: 0, light: 0, crossing: false };
  const run = (band: Band, target: number | null, frames: number) => {
    for (let i = 0; i < frames; i++) band = moveBand(band, target, 1 / 60, 1.5, 9);
    return band;
  };
  expect(run(out, null, 600)).toEqual(out); // nothing without the pointer

  expect(run(out, 3, 1).at).toBe(3); // it starts under the mouse
  const under = run(out, 3, 60);
  expect(under.light).toBeCloseTo(1, 2);
  expect(run(under, 5, 60).at).toBeCloseTo(5, 2);

  const left = run(under, null, 60);
  expect(left).toMatchObject({ at: expect.closeTo(4.5, 2), crossing: true });
  expect(run(left, null, 600)).toMatchObject({ light: 0, crossing: false });
});
