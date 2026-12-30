// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ReportPanel from '../components/ReportPanel';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the report card in Settings', () => {
  it('shows the report before it can be copied, and copies exactly that', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ text: 'Version: 1\nShows: none' }))),
    );
    render(<ReportPanel />);
    expect(screen.queryByRole('button', { name: 'Copy a report' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show the report' }));
    expect(await screen.findByText(/Shows: none/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Copy a report/ }));
    expect(await navigator.clipboard.readText()).toBe('Version: 1\nShows: none');
  });

  it('says when it cannot be made', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"error":"Internal error"}', { status: 500 })),
    );
    render(<ReportPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Show the report' }));
    expect(await screen.findByText('Internal error')).toBeTruthy();
  });
});
