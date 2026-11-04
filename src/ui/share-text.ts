import * as Clipboard from 'expo-clipboard';
import { Platform, Share } from 'react-native';

/**
 * Partage un texte. Sur le web, `Share.share` n'existe que si le navigateur
 * expose `navigator.share` (surtout mobile) : à défaut on copie dans le
 * presse-papiers. Renvoie `'copied'` dans ce cas, pour que l'écran l'indique.
 */
export async function shareText(message: string): Promise<'shared' | 'copied'> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !('share' in navigator)) {
    await Clipboard.setStringAsync(message);
    return 'copied';
  }
  await Share.share({ message });
  return 'shared';
}
