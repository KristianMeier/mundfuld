import type { NewActivity } from '@mundfuld/shared';
// Static import: Metro puts everything in one bundle anyway, and Hermes loads bytecode lazily.
import { FitParseError, parseActivityFile } from '@mundfuld/shared/fit';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { da } from '@/i18n/da';
import { ensureTextDecoder } from './text-decoder';

/** A .FIT/.zip file the phone could not read, with a Danish message. */
export class ActivityFileError extends Error {}

/**
 * Parses activity file bytes ON THE PHONE with Garmin's FIT SDK (via '@mundfuld/shared/fit').
 * GPS tracks, heart rate and every other record stay on the phone; only the summary is
 * returned (and later sent to the API).
 */
export function parseActivityBytes(bytes: Uint8Array): NewActivity[] {
  // The SDK creates a TextDecoder per stream; Hermes may not have one.
  ensureTextDecoder();
  try {
    return parseActivityFile(bytes);
  } catch (err) {
    if (err instanceof FitParseError) throw new ActivityFileError(da.activity.errors[err.code]);
    throw new ActivityFileError(da.activity.errors.CORRUPT);
  }
}

/**
 * "Tilføj fra .FIT-fil": the system file picker (Filer / Downloads / Drev), then the bytes.
 * Any type is allowed – .fit has no registered MIME type, so filtering would hide the files.
 * Returns null when the user cancels.
 */
export async function pickActivityFile(): Promise<NewActivity[] | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: '*/*',
    copyToCacheDirectory: true,
    multiple: false,
  });
  const asset = res.canceled ? null : res.assets[0];
  if (!asset) return null;
  const file = new File(asset.uri);
  try {
    return parseActivityBytes(new Uint8Array(await file.arrayBuffer()));
  } finally {
    // The cache copy is not needed any more (the file never leaves the phone anyway).
    try {
      file.delete();
    } catch {
      // ignore
    }
  }
}
