import type { Href, useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

/**
 * Retour arrière avec repli. Sur le web, une page ouverte directement par son
 * URL (lien, rechargement) n'a pas d'historique : `router.back()` ne ferait
 * rien et l'écran resterait vide après une suppression.
 */
export function goBack(router: Router, fallback: Href): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
