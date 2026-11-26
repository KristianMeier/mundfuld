/** When the staged progress messages change while Claude works (SPEC.md F4 "Fælles"). */
export const STEP_DELAYS_MS = { matching: 1500, almost: 5000 } as const;

/**
 * Photo (M6): one request does it all, so the steps are timed guesses. With a comment the
 * server first transcribes it ("Skriver det ned…"), then Claude looks at the photo.
 */
export const PHOTO_STEP_DELAYS_MS = {
  withVoice: { looking: 2000, matching: 6000, almost: 10000 },
  photoOnly: { looking: 0, matching: 4000, almost: 8000 },
} as const;
