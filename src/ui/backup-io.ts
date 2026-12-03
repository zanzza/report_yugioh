import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * Entrée/sortie des fichiers de sauvegarde — version Android/iOS.
 * La version web est dans `backup-io.web.ts` (Metro la choisit seule) ;
 * les deux doivent garder la même signature.
 */

/** Écrit le fichier puis ouvre la feuille de partage. Renvoie un message d'information éventuel. */
export async function saveBackupFile(fileName: string, content: string): Promise<string | null> {
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(content);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Sauvegarde report_yugioh',
    });
    return null;
  }
  return `Fichier écrit dans :\n${file.uri}`;
}

/** Fait choisir un fichier JSON et renvoie son texte, ou `null` si annulé. */
export async function pickBackupText(): Promise<string | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json'] });
  if (picked.canceled) return null;
  return picked.result.text();
}
