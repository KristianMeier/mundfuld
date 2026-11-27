import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { da } from '@/i18n/da';

/**
 * Writes the export JSON to the app's cache folder and opens the system share sheet, where
 * the user can save it to Files/Drive or send it. The file is overwritten on the next export
 * and the OS may clear the cache folder at any time; nothing is kept elsewhere.
 */
export async function shareExportFile(json: string, fileName: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error(da.settings.shareUnavailable);
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  await file.write(json);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: da.settings.exportDialogTitle,
  });
}
