import { rugbroedDetail } from '@/test-utils/fake-api';
import { cancelPick, completePick, isPicking, startPick } from './pick-store';

describe('pick-store', () => {
  afterEach(() => cancelPick());

  it('delivers one pick to the registered handler and then forgets it', () => {
    const onPick = jest.fn();
    expect(isPicking()).toBe(false);
    startPick(onPick);
    expect(isPicking()).toBe(true);
    const picked = { food: rugbroedDetail, grams: 90, unit: 'skive', unitCount: 2 };
    expect(completePick(picked)).toBe(true);
    expect(onPick).toHaveBeenCalledWith(picked);
    expect(isPicking()).toBe(false);
    expect(completePick(picked)).toBe(false);
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it('cancelPick drops the handler, and a new startPick replaces the old one', () => {
    const first = jest.fn();
    const second = jest.fn();
    startPick(first);
    cancelPick();
    expect(isPicking()).toBe(false);
    startPick(first);
    startPick(second);
    completePick({ food: rugbroedDetail, grams: 100, unit: null, unitCount: null });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
