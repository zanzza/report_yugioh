import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useEventWithRounds } from '@/hooks/use-data';
import { generateEventSummary, splitSummary } from '@/logic/summary';
import { SegmentedControl } from '@/ui/components/form-controls';
import { shareText } from '@/ui/share-text';
import { AppButton, EmptyState } from '@/ui/components/primitives';
import { fontSize, radius, spacing, useTheme } from '@/ui/theme';

const MODES = [
  { value: 'full', label: 'Complet' },
  { value: 'compact', label: 'Compact' },
] as const;

type Mode = (typeof MODES)[number]['value'];

export default function SummaryScreen() {
  const colors = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const eventId = Number(id);

  const { data, loading } = useEventWithRounds(Number.isFinite(eventId) ? eventId : null);
  const [mode, setMode] = useState<Mode>('full');
  /** Index de la dernière partie copiée, pour l'indiquer sur son bouton. */
  const [copiedPart, setCopiedPart] = useState<number | null>(null);

  // Un résumé trop long pour un seul message est découpé en plusieurs parties.
  const parts = useMemo(
    () => (data ? splitSummary(generateEventSummary(data, { compact: mode === 'compact' })) : []),
    [data, mode]
  );

  if (loading) return null;
  if (!data) return <EmptyState title="Event introuvable" />;

  const copy = async (index: number) => {
    await Clipboard.setStringAsync(parts[index]);
    setCopiedPart(index);
  };

  const multiple = parts.length > 1;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <SegmentedControl
        options={MODES}
        value={mode}
        onChange={(next) => {
          setMode(next);
          setCopiedPart(null);
        }}
      />

      {multiple ? (
        <Text style={[styles.hint, { color: colors.textMuted }]}>
          Résumé trop long pour un seul message : il est découpé en {parts.length} parties à envoyer
          l’une après l’autre.
        </Text>
      ) : null}

      {parts.map((part, index) => (
        <View key={index} style={styles.part}>
          {multiple ? (
            <Text style={[styles.partTitle, { color: colors.textMuted }]}>
              Partie {index + 1}/{parts.length} · {part.length} caractères
            </Text>
          ) : null}

          <View
            style={[styles.paper, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text selectable style={[styles.text, { color: colors.text }]}>
              {part}
            </Text>
          </View>

          <View style={styles.actions}>
            <AppButton
              label={copiedPart === index ? 'Copié ✓' : 'Copier'}
              style={styles.flex}
              onPress={() => void copy(index)}
            />
            <AppButton
              label="Partager"
              variant="secondary"
              style={styles.flex}
              onPress={() => void shareText(part)}
            />
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  flex: {
    flex: 1,
  },
  part: {
    gap: spacing.sm,
  },
  partTitle: {
    fontSize: fontSize.small,
    fontWeight: '600',
  },
  hint: {
    fontSize: fontSize.small,
  },
  paper: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
  },
  text: {
    fontSize: fontSize.small,
    lineHeight: 21,
    fontVariant: ['tabular-nums'],
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
