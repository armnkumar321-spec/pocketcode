import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isKeyboardOpen, trackVisualViewport } from './visualViewport';

class FakeVisualViewport extends EventTarget {
  height = 740;
  width = 360;
  offsetTop = 0;
  scale = 1;
}

let vv: FakeVisualViewport;
let stop: () => void;
const root = document.documentElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  vv = new FakeVisualViewport();
  Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
  stop = trackVisualViewport(root);
});

afterEach(() => {
  stop();
  vi.useRealTimers();
});

function change(patch: Partial<FakeVisualViewport>) {
  Object.assign(vv, patch);
  vv.dispatchEvent(new Event('resize'));
  vi.advanceTimersToNextFrame();
}

describe('trackVisualViewport', () => {
  it('mirrors the visual viewport into CSS variables', () => {
    expect(root.style.getPropertyValue('--vv-height')).toBe('740px');
    expect(root.dataset.keyboard).toBe('closed');
  });

  it('flags the keyboard as open when the viewport shrinks at the same width (iOS)', () => {
    change({ height: 400, offsetTop: 120 });
    expect(root.style.getPropertyValue('--vv-height')).toBe('400px');
    expect(root.style.getPropertyValue('--vv-offset-top')).toBe('120px');
    expect(root.dataset.keyboard).toBe('open');

    change({ height: 740, offsetTop: 0 });
    expect(root.dataset.keyboard).toBe('closed');
  });

  it('resets the baseline on rotation instead of reporting a keyboard', () => {
    change({ width: 740, height: 360 });
    expect(root.dataset.keyboard).toBe('closed');
  });

  it('ignores pinch-zoom', () => {
    change({ height: 300, scale: 2 });
    expect(root.style.getPropertyValue('--vv-height')).toBe('740px');
  });
});

describe('isKeyboardOpen', () => {
  it('needs a baseline and a >25% loss', () => {
    expect(isKeyboardOpen(500, 0)).toBe(false);
    expect(isKeyboardOpen(600, 740)).toBe(false);
    expect(isKeyboardOpen(500, 740)).toBe(true);
  });
});
