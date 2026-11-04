/**
 * Entrée/sortie des fichiers de sauvegarde — version web (PWA).
 * `expo-file-system` n'existe pas sur le web : téléchargement via un `Blob`
 * et sélection via un `<input type="file">`.
 */

export async function saveBackupFile(fileName: string, content: string): Promise<string | null> {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return null;
}

export function pickBackupText(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      file.text().then(resolve, reject);
    };
    // Fermer le sélecteur sans choisir ne déclenche pas `change` partout.
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
