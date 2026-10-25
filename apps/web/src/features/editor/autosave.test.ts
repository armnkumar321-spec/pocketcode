import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutosaver, flushOnHide, type SaveStatus } from './autosave';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createAutosaver', () => {
  it('debounces a burst of edits into one save after 500 ms', async () => {
    const save = vi.fn(async () => {});
    const saver = createAutosaver(save);
    saver.schedule();
    await vi.advanceTimersByTimeAsync(300);
    saver.schedule();
    await vi.advanceTimersByTimeAsync(499);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('flush saves immediately and is a no-op when nothing is pending', async () => {
    const save = vi.fn(async () => {});
    const saver = createAutosaver(save);
    await saver.flush();
    expect(save).not.toHaveBeenCalled();
    saver.schedule();
    expect(saver.hasPending()).toBe(true);
    await saver.flush();
    expect(saver.hasPending()).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('serialises saves so a slow write never finishes after a newer one', async () => {
    const order: string[] = [];
    let call = 0;
    const save = vi.fn(async () => {
      const id = ++call;
      order.push(`start${id}`);
      await new Promise((r) => setTimeout(r, id === 1 ? 100 : 10));
      order.push(`end${id}`);
    });
    const saver = createAutosaver(save);
    saver.schedule();
    void saver.flush();
    saver.schedule();
    const done = saver.flush();
    await vi.advanceTimersByTimeAsync(200);
    await done;
    expect(order).toEqual(['start1', 'end1', 'start2', 'end2']);
  });

  it('reports status and retries after a failed save', async () => {
    const statuses: SaveStatus[] = [];
    const save = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('quota'))
      .mockResolvedValue();
    const saver = createAutosaver(save, (s) => statuses.push(s));
    saver.schedule();
    await saver.flush();
    expect(statuses).toEqual(['dirty', 'saving', 'error']);
    await saver.flush();
    expect(save).toHaveBeenCalledTimes(2);
    expect(statuses.at(-1)).toBe('saved');
  });
});

describe('flushOnHide', () => {
  it('flushes when the page becomes hidden or is hidden via pagehide', () => {
    const saver = { flush: vi.fn(async () => {}) };
    const stop = flushOnHide(saver.flush);
    const visibility = vi.spyOn(document, 'visibilityState', 'get');

    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(saver.flush).not.toHaveBeenCalled();

    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    expect(saver.flush).toHaveBeenCalledTimes(2);

    stop();
    window.dispatchEvent(new Event('pagehide'));
    expect(saver.flush).toHaveBeenCalledTimes(2);
  });
});
