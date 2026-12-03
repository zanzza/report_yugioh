import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { insertRound } from '@/db/rounds.repo';
import { useEventWithRounds, useNextRoundNumber } from '@/hooks/use-data';
import { goBack } from '@/ui/navigation';
import { RoundForm, emptyRoundDraft } from '@/ui/forms/round-form';

export default function NewRoundScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const eventId = Number(id);

  const { data: nextNumber, loading } = useNextRoundNumber(
    Number.isFinite(eventId) ? eventId : null
  );

  const { data, loading: loadingEvent } = useEventWithRounds(
    Number.isFinite(eventId) ? eventId : null
  );

  // On attend le numéro de ronde plutôt que d'afficher « Ronde 1 » puis de le
  // corriger sous les doigts.
  if (loading || loadingEvent || nextNumber === undefined) return null;

  // Sur un YCS, la journée reprend celle de la dernière ronde, J1 par défaut.
  const isYcs = data?.event.type === 'YCS';
  const day = isYcs ? (data.rounds[data.rounds.length - 1]?.day ?? 1) : null;

  return (
    <RoundForm
      initial={emptyRoundDraft(nextNumber, day)}
      showDay={isYcs}
      submitLabel="Enregistrer"
      onSubmit={async (draft) => {
        await insertRound(db, eventId, draft);
        goBack(router, `/events/${eventId}`);
      }}
      onSubmitNext={async (draft) => {
        await insertRound(db, eventId, draft);
      }}
    />
  );
}
