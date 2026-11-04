import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  View,
  type LayoutChangeEvent,
  type ScrollViewProps,
} from 'react-native';

/**
 * Gestion du clavier, commune à tous les écrans qui ont un champ de saisie.
 *
 * Le but : pavé numérique ouvert, on peut **toujours scroller tout l'écran** et
 * **rien n'est caché dessous**. On ne suppose pas que la fenêtre se
 * redimensionne toute seule (ce n'est pas le cas en edge-to-edge Android) : on
 * mesure plutôt de combien le clavier recouvre réellement la vue, et on réserve
 * exactement cet espace en bas. Si la fenêtre s'est déjà redimensionnée, le
 * recouvrement mesuré est nul et on n'ajoute rien — pas de double compensation.
 */
const SHOW_EVENT = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
const HIDE_EVENT = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

export function useKeyboardOverlap() {
  const ref = useRef<View>(null);
  // Hauteur du haut du clavier dans l'écran, ou `null` quand il est fermé.
  const keyboardTop = useRef<number | null>(null);
  const [overlap, setOverlap] = useState(0);

  const measure = useCallback(() => {
    const top = keyboardTop.current;
    if (top === null) {
      setOverlap(0);
      return;
    }
    ref.current?.measureInWindow((_x, y, _width, height) => {
      setOverlap(Math.max(0, Math.round(y + height - top)));
    });
  }, []);

  useEffect(() => {
    const show = Keyboard.addListener(SHOW_EVENT, (event) => {
      keyboardTop.current = event.endCoordinates.screenY;
      measure();
    });
    const hide = Keyboard.addListener(HIDE_EVENT, () => {
      keyboardTop.current = null;
      setOverlap(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [measure]);

  // Si la fenêtre se redimensionne après l'événement clavier, on re-mesure.
  const onLayout = useCallback((_event: LayoutChangeEvent) => measure(), [measure]);

  return { ref, overlap, onLayout };
}

/**
 * `ScrollView` qui se raccourcit de la hauteur du clavier : la zone visible
 * s'arrête au-dessus du pavé, et tout le contenu reste atteignable en scrollant.
 * Taper ailleurs que sur un champ garde le clavier ; tirer la liste le ferme.
 */
export function KeyboardAwareScrollView({ children, style, ...props }: ScrollViewProps) {
  const { ref, overlap, onLayout } = useKeyboardOverlap();

  return (
    <View ref={ref} onLayout={onLayout} style={[{ flex: 1, paddingBottom: overlap }, style]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        {...props}>
        {children}
      </ScrollView>
    </View>
  );
}
