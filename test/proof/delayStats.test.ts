import { describe, expect, it } from 'vitest';
import { delayStats } from '../../src/proof/proofRun';

describe('delayStats', () => {
  it('gives the middle value of an odd count and the worst', () => {
    const rows = [5000, 1000, 9000].map((delayMs) => ({ detectedBy: 'event' as const, delayMs }));
    expect(delayStats(rows)).toEqual([{ by: 'event', medianMs: 5000, worstMs: 9000, n: 3 }]);
  });

  it('averages the two middle values of an even count, rounded to the millisecond', () => {
    const rows = [4000, 1000, 2001, 70000].map((delayMs) => ({ detectedBy: 'sweep' as const, delayMs }));
    // sorted 1000, 2001, 4000, 70000: (2001 + 4000) / 2 = 3000.5 -> 3001
    expect(delayStats(rows)).toEqual([{ by: 'sweep', medianMs: 3001, worstMs: 70000, n: 4 }]);
  });

  it('keeps one line per detected_by in a fixed order and leaves out empty ones', () => {
    const rows = [
      { detectedBy: 'check_now' as const, delayMs: 300 },
      { detectedBy: 'event' as const, delayMs: 20 },
      { detectedBy: 'event' as const, delayMs: 40 },
      { detectedBy: 'check_now' as const, delayMs: 100 },
      { detectedBy: 'check_now' as const, delayMs: 200 },
    ];
    expect(delayStats(rows)).toEqual([
      { by: 'event', medianMs: 30, worstMs: 40, n: 2 },
      { by: 'check_now', medianMs: 200, worstMs: 300, n: 3 },
    ]);
  });

  it('is empty with no rows', () => {
    expect(delayStats([])).toEqual([]);
  });
});
