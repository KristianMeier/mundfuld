import { IMAGE_JPEG_QUALITY, IMAGE_MAX_BYTES, IMAGE_MAX_EDGE } from '@mundfuld/shared';
import * as Audio from 'expo-audio';
import { AudioQuality, IOSOutputFormat, type RecordingOptions } from 'expo-audio';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import type { UploadFile } from '@/lib/api';

/**
 * Recording settings for "Tal" and "Billede + tale" (docs/decisions/M11-3.md): AAC in an MPEG-4
 * container (.m4a, `ftyp` magic bytes, which the server accepts), mono, 64 kbit/s. 60 s ≈ 0.5 MB,
 * far below the 4 MB limit, and plenty for speech (Scribe resamples anyway).
 */
export const VOICE_RECORDING: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 64000,
  // Audio level for the live meter while recording (status.metering, dBFS).
  isMeteringEnabled: true,
  // Required by expo-audio's RecordingOptions type; the app is iOS-only and never uses it.
  android: { outputFormat: 'mpeg4', audioEncoder: 'aac' },
  ios: {
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MEDIUM,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: { mimeType: 'audio/webm', bitsPerSecond: 64000 },
};

/**
 * True while the app has never asked for the microphone (the system prompt is still to come).
 * False when it cannot be read (then no explainer is shown).
 */
export async function micPermissionUndetermined(): Promise<boolean> {
  try {
    const p = await Audio.getRecordingPermissionsAsync();
    return String(p.status) === 'undetermined' && p.canAskAgain !== false;
  } catch {
    return false;
  }
}

/** The recording as a multipart file part. The server checks magic bytes, not the MIME type. */
export function audioFile(uri: string): UploadFile {
  return { uri, name: 'tale.m4a', type: 'audio/mp4' };
}

export function imageFile(uri: string): UploadFile {
  return { uri, name: 'billede.jpg', type: 'image/jpeg' };
}

/** Size of a local file in bytes (0 if it cannot be read). */
export function fileSize(uri: string): number {
  try {
    return new File(uri).size ?? 0;
  } catch {
    return 0;
  }
}

/** Deletes a temporary photo/recording; photos and audio are never kept (SPEC.md 6.1). */
export function deleteFile(uri: string | null | undefined): void {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // Cache files are cleaned up by the OS anyway.
  }
}

export type PreparedPhoto = { uri: string; width: number; height: number; size: number };
export type PhotoProblem = 'unreadable' | 'tooBig' | 'failed';

export class PhotoError extends Error {
  constructor(readonly problem: PhotoProblem) {
    super(problem);
    this.name = 'PhotoError';
  }
}

/** Width/height after scaling so the longest side is at most `max` (never scaled up). */
export function fitWithin(
  width: number,
  height: number,
  max = IMAGE_MAX_EDGE,
): { width: number; height: number } | null {
  const longest = Math.max(width, height);
  if (longest <= max) return null;
  const scale = max / longest;
  return width >= height
    ? { width: max, height: Math.round(height * scale) }
    : { width: Math.round(width * scale), height: max };
}

/**
 * Scales the photo so the longest side is ≤ 1568 px and saves it as JPEG 0.8 – the same as the
 * web's image-compress.ts. Re-encoding writes a new file without EXIF (GPS, camera, time).
 * The image is decoded first, so width/height are after the EXIF orientation is applied.
 */
export async function preparePhoto(uri: string): Promise<PreparedPhoto> {
  let decoded;
  try {
    decoded = await ImageManipulator.manipulate(uri).renderAsync();
  } catch {
    throw new PhotoError('unreadable');
  }
  try {
    const target = fitWithin(decoded.width, decoded.height);
    const image = target
      ? await ImageManipulator.manipulate(decoded)
          .resize(
            decoded.width >= decoded.height ? { width: target.width } : { height: target.height },
          )
          .renderAsync()
      : decoded;
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: IMAGE_JPEG_QUALITY });
    const size = fileSize(saved.uri);
    if (size > IMAGE_MAX_BYTES) {
      deleteFile(saved.uri);
      throw new PhotoError('tooBig');
    }
    return { uri: saved.uri, width: saved.width, height: saved.height, size };
  } catch (err) {
    if (err instanceof PhotoError) throw err;
    throw new PhotoError('failed');
  }
}

export type PickOutcome =
  { kind: 'picked'; uri: string } | { kind: 'canceled' } | { kind: 'denied'; canAskAgain: boolean };

/**
 * Opens the camera or the photo library. The camera needs the CAMERA permission (asked here,
 * with the Danish text from app.json). The library uses the system photo picker (PHPicker),
 * which needs no permission.
 */
export async function pickPhoto(source: 'camera' | 'library'): Promise<PickOutcome> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    exif: false,
    allowsEditing: false,
  };
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { kind: 'denied', canAskAgain: perm.canAskAgain };
  }
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? { kind: 'picked', uri: asset.uri } : { kind: 'canceled' };
}
