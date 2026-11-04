import { useSyncExternalStore } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { fontSize, radius, spacing, TOUCH_TARGET, useTheme } from './theme';

/**
 * `Alert.alert` multiplateforme.
 *
 * Sur Android/iOS on délègue à `Alert.alert`. Sur le web, celui de
 * react-native-web est un **no-op** : les confirmations de suppression ne
 * s'afficheraient jamais. On rend donc une modale maison via {@link AlertHost},
 * à monter une fois dans le layout racine.
 */
export interface AlertButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void | Promise<void>;
}

interface PendingAlert {
  title: string;
  message?: string;
  buttons: AlertButton[];
}

let pending: PendingAlert | null = null;
const listeners = new Set<() => void>();

function publish(next: PendingAlert | null) {
  pending = next;
  listeners.forEach((listener) => listener());
}

export function alert(title: string, message?: string, buttons?: AlertButton[]): void {
  const resolved = buttons?.length ? buttons : [{ text: 'OK' }];

  if (Platform.OS !== 'web') {
    Alert.alert(title, message, resolved);
    return;
  }
  publish({ title, message, buttons: resolved });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function AlertHost() {
  const colors = useTheme();
  const current = useSyncExternalStore(
    subscribe,
    () => pending,
    () => null
  );

  if (Platform.OS !== 'web' || current === null) return null;

  const close = () => publish(null);
  const cancel = current.buttons.find((b) => b.style === 'cancel');

  return (
    <Modal
      transparent
      animationType="fade"
      visible
      onRequestClose={() => {
        close();
        void cancel?.onPress?.();
      }}>
      <View style={styles.backdrop}>
        <View
          style={[styles.box, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.text }]}>{current.title}</Text>
          {current.message ? (
            <Text style={[styles.message, { color: colors.textMuted }]}>{current.message}</Text>
          ) : null}

          <View style={styles.buttons}>
            {current.buttons.map((button, index) => (
              <Pressable
                key={`${button.text}-${index}`}
                accessibilityRole="button"
                onPress={() => {
                  close();
                  void button.onPress?.();
                }}
                style={[styles.button, { borderColor: colors.border }]}>
                <Text
                  style={{
                    color: button.style === 'destructive' ? colors.danger : colors.primary,
                    fontSize: fontSize.body,
                    fontWeight: button.style === 'cancel' ? '400' : '700',
                  }}>
                  {button.text}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  box: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: {
    fontSize: fontSize.subtitle,
    fontWeight: '700',
  },
  message: {
    fontSize: fontSize.body,
    lineHeight: 22,
  },
  buttons: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  button: {
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
