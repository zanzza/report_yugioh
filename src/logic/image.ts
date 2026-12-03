/** Plus grand côté d'une image de liste enregistrée : assez pour lire les cartes. */
export const DECK_IMAGE_MAX_SIDE = 1600;

/**
 * Redimensionnement à demander pour que l'image tienne dans `max` pixels de
 * côté, proportions conservées. `null` si elle est déjà assez petite.
 */
export function resizeToFit(
  width: number,
  height: number,
  max: number = DECK_IMAGE_MAX_SIDE
): { width: number } | { height: number } | null {
  if (Math.max(width, height) <= max) return null;
  return width >= height ? { width: max } : { height: max };
}

/**
 * L'image est stockée dans la base sous forme de `data:` URI, ce qui la fait
 * suivre dans les sauvegardes. Seul ce format est accepté à l'import.
 */
export function isValidImageDataUri(value: string): boolean {
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}
