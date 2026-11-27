import type { Href } from 'expo-router';

/**
 * The diary tab. It lives at src/app/(tabs)/index.tsx, which serves "/", but the generated
 * typed routes only list "/index" and "/(tabs)/index" for a group's index – hence the cast.
 */
export const DIARY_HREF = '/' as Href;
