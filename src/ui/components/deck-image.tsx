import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';

import { resizeToFit } from '@/logic/image';
import { alert } from '@/ui/alert';
import { AppButton, SectionTitle } from '@/ui/components/primitives';
import { radius, spacing, useTheme } from '@/ui/theme';

/** Choisit une image dans la galerie et la réduit. `null` si l'utilisateur annule. */
async function pickDeckImage(): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
  if (picked.canceled) return null;

  const { uri, width, height } = picked.assets[0];
  const context = ImageManipulator.manipulate(uri);
  const size = resizeToFit(width, height);
  if (size) context.resize(size);

  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!saved.base64) throw new Error('Image vide');
  return `data:image/jpeg;base64,${saved.base64}`;
}

/** Vignette de la liste jouée ; un appui l'affiche en plein écran. */
export function DeckImagePreview({ uri }: { uri: string }) {
  const colors = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Agrandir l'image de la liste"
        onPress={() => setOpen(true)}>
        <Image
          source={{ uri }}
          resizeMode="contain"
          style={[styles.preview, { backgroundColor: colors.surfaceRaised }]}
        />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fermer l'image"
          style={styles.backdrop}
          onPress={() => setOpen(false)}>
          <Image source={{ uri }} resizeMode="contain" style={styles.full} />
        </Pressable>
      </Modal>
    </>
  );
}

/** Champ de formulaire : ajouter, remplacer ou retirer l'image de la liste. */
export function DeckImageField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);

  const pick = async () => {
    setBusy(true);
    try {
      const image = await pickDeckImage();
      if (image !== null) onChange(image);
    } catch {
      alert('Image impossible à ajouter', 'Essaie avec une autre image.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.group}>
      <SectionTitle>Image de la liste</SectionTitle>
      {value !== null ? <DeckImagePreview uri={value} /> : null}
      <AppButton
        label={busy ? 'Chargement…' : value === null ? 'Ajouter une image' : "Changer l'image"}
        variant="secondary"
        onPress={() => void pick()}
        disabled={busy}
      />
      {value !== null ? (
        <AppButton label="Retirer l'image" variant="danger" onPress={() => onChange(null)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: spacing.sm,
  },
  preview: {
    width: '100%',
    height: 220,
    borderRadius: radius.md,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    padding: spacing.sm,
  },
  full: {
    flex: 1,
    width: '100%',
  },
});
