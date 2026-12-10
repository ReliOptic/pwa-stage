import { describe, expect, it, vi } from 'vitest';
import { verifySafeAreaDelivery } from '../../src/services/safe-area-guard';

const intended = { top: 62, right: 0, bottom: 34, left: 0 };
const ctx = { webContentsId: 1 };
const reading = (value: unknown) => ({ result: { value } });

describe('safe-area delivery guard', () => {
  it('accepts a page that already receives the intended top', async () => {
    const send = vi.fn().mockResolvedValue(reading(62));
    expect(await verifySafeAreaDelivery(send, intended, ctx)).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('re-sends the override once when the page reads 0 and accepts the corrected value', async () => {
    const send = vi.fn()
      .mockResolvedValueOnce(reading(0))
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(reading(62));
    expect(await verifySafeAreaDelivery(send, intended, ctx)).toBe(true);
    expect(send).toHaveBeenNthCalledWith(2, 'Emulation.setSafeAreaInsetsOverride', expect.objectContaining({ insets: expect.objectContaining({ top: 62 }) }));
  });

  it('reports a mismatch when the page still reads the wrong top', async () => {
    const send = vi.fn().mockResolvedValue(reading(0));
    expect(await verifySafeAreaDelivery(send, intended, ctx)).toBe(false);
  });

  it('does not fail when there is nothing to read yet', async () => {
    expect(await verifySafeAreaDelivery(vi.fn().mockResolvedValue({}), intended, ctx)).toBe(true);
    expect(await verifySafeAreaDelivery(vi.fn().mockRejectedValue(new Error('no page')), intended, ctx)).toBe(true);
  });
});
