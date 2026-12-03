import { isEventType } from '@/logic/constants';
import { cleanDeckName } from '@/logic/decks';
import { matchOutcome } from '@/logic/match';
import type { EventDraft, Round, RoundDraft, TournamentEvent } from '@/logic/types';

/**
 * Traduction lignes SQLite ↔ types de domaine.
 *
 * SQLite n'a pas de booléen : c'est **ici et nulle part ailleurs** que se fait
 * la conversion `0 | 1` ↔ `boolean`, pour que le reste du code n'ait jamais à
 * s'en soucier.
 */

export interface EventRow {
  id: number;
  name: string;
  type: string;
  date: string;
  player_count: number | null;
  final_result: string | null;
  final_standing: number | null;
  my_deck: string | null;
  deck_list_url: string | null;
  deck_list_image: string | null;
  paid_event: number;
  paid_accommodation: number;
  paid_transport: number;
  transport_name: string | null;
  notes: string | null;
}

export interface RoundRow {
  id: number;
  event_id: number;
  round_number: number;
  day: number | null;
  dice_won: number | null;
  my_wins: number;
  opp_wins: number;
  opponent_name: string | null;
  opponent_deck: string | null;
  comment: string | null;
  lost_to_tilt: number;
  tilt_reason: string | null;
}

const toBool = (value: number | null): boolean => value === 1;
const fromBool = (value: boolean): number => (value ? 1 : 0);

export function rowToEvent(row: EventRow): TournamentEvent {
  return {
    id: row.id,
    name: row.name,
    // Un type inconnu (base éditée à la main, ancienne version) devient « Autre »
    // plutôt que de casser l'affichage.
    type: isEventType(row.type) ? row.type : 'OTHER',
    date: row.date,
    playerCount: row.player_count,
    finalResult: row.final_result,
    finalStanding: row.final_standing,
    myDeck: row.my_deck,
    deckListUrl: row.deck_list_url,
    deckListImage: row.deck_list_image,
    paidEvent: toBool(row.paid_event),
    paidAccommodation: toBool(row.paid_accommodation),
    paidTransport: toBool(row.paid_transport),
    transportName: row.transport_name,
    notes: row.notes,
  };
}

export function rowToRound(row: RoundRow): Round {
  return {
    id: row.id,
    eventId: row.event_id,
    roundNumber: row.round_number,
    day: row.day === 1 || row.day === 2 ? row.day : null,
    diceWon: row.dice_won === null ? null : toBool(row.dice_won),
    myWins: row.my_wins,
    oppWins: row.opp_wins,
    opponentName: row.opponent_name,
    opponentDeck: row.opponent_deck,
    comment: row.comment,
    lostToTilt: toBool(row.lost_to_tilt),
    tiltReason: row.tilt_reason,
  };
}

function trimOrNull(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** Paramètres nommés pour un `INSERT`/`UPDATE` d'event. */
export function eventToParams(draft: EventDraft) {
  return {
    $name: draft.name.trim(),
    $type: draft.type,
    $date: draft.date,
    $player_count: draft.playerCount,
    $final_result: trimOrNull(draft.finalResult),
    $final_standing: draft.finalStanding,
    // Les noms de decks sont normalisés à l'écriture (espaces doubles retirés)
    // pour limiter la fragmentation des groupes de stats.
    $my_deck: cleanDeckName(draft.myDeck),
    $deck_list_url: trimOrNull(draft.deckListUrl),
    $deck_list_image: draft.deckListImage,
    $paid_event: fromBool(draft.paidEvent),
    $paid_accommodation: fromBool(draft.paidAccommodation),
    $paid_transport: fromBool(draft.paidTransport),
    $transport_name: trimOrNull(draft.transportName),
    $notes: trimOrNull(draft.notes),
  };
}

/**
 * Paramètres nommés pour un `INSERT`/`UPDATE` de ronde. `event_id` n'y figure
 * pas : il n'est lié qu'à l'insertion, et un paramètre nommé inutilisé ferait
 * échouer la requête.
 */
export function roundToParams(draft: RoundDraft) {
  // Le tilt n'explique qu'une défaite : un score modifié après coup ne doit pas
  // laisser un tilt orphelin qui fausserait les stats.
  const tilt = draft.lostToTilt && matchOutcome(draft) === 'LOSS';

  return {
    $round_number: draft.roundNumber,
    $day: draft.day,
    $dice_won: draft.diceWon === null ? null : fromBool(draft.diceWon),
    $my_wins: draft.myWins,
    $opp_wins: draft.oppWins,
    $opponent_name: trimOrNull(draft.opponentName),
    $opponent_deck: cleanDeckName(draft.opponentDeck),
    $comment: trimOrNull(draft.comment),
    $lost_to_tilt: fromBool(tilt),
    $tilt_reason: tilt ? trimOrNull(draft.tiltReason) : null,
  };
}

/** Prépare un event existant pour être réédité dans le formulaire. */
export function eventToDraft(event: TournamentEvent): EventDraft {
  const { id: _id, ...draft } = event;
  return draft;
}

/** Prépare une ronde existante pour être rééditée dans le formulaire. */
export function roundToDraft(round: Round): RoundDraft {
  return {
    roundNumber: round.roundNumber,
    day: round.day,
    diceWon: round.diceWon,
    myWins: round.myWins,
    oppWins: round.oppWins,
    opponentName: round.opponentName,
    opponentDeck: round.opponentDeck,
    comment: round.comment,
    lostToTilt: round.lostToTilt,
    tiltReason: round.tiltReason,
  };
}
