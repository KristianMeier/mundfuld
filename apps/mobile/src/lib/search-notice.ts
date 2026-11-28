/**
 * "Gemt i frokost": the food detail (a pushed screen) saves and pops back to the Søg tab, which
 * shows this message when it comes back into view. In memory only, read once.
 */
let pending: string | null = null;

export const searchNotice = {
  set(message: string): void {
    pending = message;
  },
  /** The message, once; null afterwards. */
  take(): string | null {
    const m = pending;
    pending = null;
    return m;
  },
};
