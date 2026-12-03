import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { roundToDraft } from '@/db/mappers';
import { deleteRound, updateRound } from '@/db/rounds.repo';
import { useEvent, useRound } from '@/hooks/use-data';
import { alert } from '@/ui/alert';
import { EmptyState } from '@/ui/components/primitives';
import { goBack } from '@/ui/navigation';
import { RoundForm } from '@/ui/forms/round-form';

export default function EditRoundScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { roundId } = useLocalSearchParams<{ roundId: string }>();
  const id = Number(roundId);

  const { data: round, loading } = useRound(Number.isFinite(id) ? id : null);

  const { data: event, loading: loadingEvent } = useEvent(round?.eventId ?? null);

  if (loading || loadingEvent) return null;
  if (!round) return <EmptyState title="Ronde introuvable" />;

  const confirmDelete = () => {
    alert(
      `Supprimer la ronde ${round.roundNumber} ?`,
      'Les rondes suivantes seront renumérotées.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            await deleteRound(db, round.id);
            goBack(router, `/events/${round.eventId}`);
          },
        },
      ]
    );
  };

  return (
    <RoundForm
      initial={roundToDraft(round)}
      showDay={event?.type === 'YCS'}
      submitLabel="Enregistrer"
      onSubmit={async (draft) => {
        await updateRound(db, round.id, draft);
        goBack(router, `/events/${round.eventId}`);
      }}
      onDelete={confirmDelete}
    />
  );
}
