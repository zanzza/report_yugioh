import { eventTypeLabel } from './constants';
import {
  formatDateFr,
  formatDateShortFr,
  formatFinalResult,
  formatGames,
  formatOutcomeLetter,
  formatPercentFr,
  formatRecord,
  formatScore,
  formatDice,
  pluralFr,
} from './format';
import { isBye, isCounted, matchOutcome } from './match';
import { computeEventStats, sortGroupsByVolume, type EventStats } from './stats';
import type { EventWithRounds, Round, Tally } from './types';

/**
 * Génère le descriptif textuel d'un event.
 *
 * Fonction **pure et déterministe** : aucun `Date.now()`, aucun `Intl`. Les
 * sections dont les données manquent sont omises — jamais de « null » affiché,
 * jamais de ligne vide orpheline. Le texte est brut (pas de Markdown) pour être
 * collable dans Discord, WhatsApp ou un SMS.
 */
export interface SummaryOptions {
  includeRounds?: boolean;
  includeComments?: boolean;
  includeMatchups?: boolean;
  includeExpenses?: boolean;
  includeNotes?: boolean;
  /** Version courte de 4 lignes, pour un partage rapide. */
  compact?: boolean;
}

const DEFAULTS: Required<SummaryOptions> = {
  includeRounds: true,
  includeComments: true,
  // Ni les matchups ni les frais n'ont leur place dans le résumé par défaut : le
  // bilan se partage tel quel (Discord, WhatsApp). Les options restent pour qui
  // les réclame.
  includeMatchups: false,
  includeExpenses: false,
  includeNotes: true,
  compact: false,
};

/** `5-2-1 en 8 rondes (dont 1 bye)`. */
function recordPhrase(tally: Tally, roundsCounted: number, byes: number): string {
  const base = `${formatRecord(tally)} en ${roundsCounted} ${pluralFr(roundsCounted, 'ronde', 'rondes')}`;
  if (byes === 0) return base;
  return `${base} (dont ${byes} ${pluralFr(byes, 'bye', 'byes')})`;
}

function roundLine(round: Round, includeComments: boolean): string {
  const prefix = `R${round.roundNumber} —`;

  if (!isCounted(round)) return `${prefix} en cours`;

  const parts: string[] = [];
  if (isBye(round)) {
    parts.push(`BYE (${formatScore(round)})`);
  } else {
    parts.push(`${formatOutcomeLetter(matchOutcome(round))} ${formatScore(round)}`);
    // Nom et deck sont facultatifs : seul ce qui est rempli apparaît.
    const opponent = [round.opponentName?.trim(), round.opponentDeck?.trim()]
      .filter(Boolean)
      .join(', ');
    if (opponent) parts.push(`vs ${opponent}`);
    parts.push(`(${formatDice(round.diceWon)})`);
  }

  let line = `${prefix} ${parts.join(' ')}`;

  if (round.lostToTilt && matchOutcome(round) === 'LOSS') {
    const why = round.tiltReason?.trim();
    line += why ? ` · tilt : ${why}` : ' · tilt';
  }

  const comment = round.comment?.trim();
  if (includeComments && comment) line += ` · « ${comment} »`;

  return line;
}

function headerLines(input: EventWithRounds): string[] {
  const { event } = input;
  const lines = [`${event.name} — ${formatDateFr(event.date)}`];

  const typePart = `Type : ${eventTypeLabel(event.type)}`;
  lines.push(
    event.playerCount !== null
      ? `${typePart} · ${event.playerCount} ${pluralFr(event.playerCount, 'joueur', 'joueurs')}`
      : typePart
  );

  const deck = event.myDeck?.trim();
  if (deck) lines.push(`Deck joué : ${deck}`);

  const result = formatFinalResult(event.finalResult, event.finalStanding, event.playerCount);
  if (result) lines.push(`Résultat final : ${result}`);

  return lines;
}

function balanceLines(stats: EventStats): string[] {
  const lines = ['BILAN'];
  lines.push(
    `Matchs : ${recordPhrase(stats.tally, stats.roundsCounted, stats.byes)} — ${formatPercentFr(
      stats.matchWinRate.value
    )}`
  );
  lines.push(`Manches : ${formatGames(stats.games)} — ${formatPercentFr(stats.gameWinRate.value)}`);

  if (stats.longestWinStreak >= 2) {
    lines.push(`Meilleure série : ${stats.longestWinStreak} victoires d'affilée`);
  }

  const { tilt } = stats;
  if (tilt.lossesToTilt > 0) {
    lines.push(
      `Tilt : ${tilt.lossesToTilt} ${pluralFr(tilt.lossesToTilt, 'défaite', 'défaites')} sur ${tilt.losses}`
    );
  }
  return lines;
}

function diceLines(stats: EventStats): string[] {
  const { dice } = stats;
  if (dice.rollsWithDie === 0) return [];

  const lines = ['LANCER DE DÉ'];
  lines.push(
    `Dé gagné ${dice.dieWon} fois sur ${dice.rollsWithDie} (${formatPercentFr(dice.dieWinRate.value)})`
  );

  if (dice.whenDieWon.tally.played > 0) {
    lines.push(
      `• Quand je gagne le dé : ${formatRecord(dice.whenDieWon.tally)} — ${formatPercentFr(
        dice.whenDieWon.matchWinRate.value
      )}`
    );
  }
  if (dice.whenDieLost.tally.played > 0) {
    lines.push(
      `• Quand je perds le dé : ${formatRecord(dice.whenDieLost.tally)} — ${formatPercentFr(
        dice.whenDieLost.matchWinRate.value
      )}`
    );
  }
  return lines;
}

function matchupLines(stats: EventStats): string[] {
  if (stats.byOpponentDeck.length === 0) return [];

  // Dans un compte-rendu, l'intérêt est « qui j'ai affronté » : on trie donc
  // par volume de rencontres, là où l'écran de stats trie par performance.
  const groups = sortGroupsByVolume(stats.byOpponentDeck.slice());
  return ['MATCHUPS', groups.map((g) => `${g.label} ${formatRecord(g.tally)}`).join(' · ')];
}

function expenseLines(input: EventWithRounds): string[] {
  const { event } = input;
  const state = (paid: boolean, label: string) => `${label} ${paid ? 'payé' : 'non payé'}`;

  const lines = [
    'FRAIS',
    [
      state(event.paidEvent, 'Événement'),
      state(event.paidAccommodation, 'Hébergement'),
      state(event.paidTransport, 'Transport'),
    ].join(' · '),
  ];

  const transport = event.transportName?.trim();
  if (transport) lines.push(`Transport : ${transport}`);

  return lines;
}

function compactLines(input: EventWithRounds, stats: EventStats): string[] {
  const { event } = input;
  const lines: string[] = [];

  const head = [`${event.name} (${formatDateShortFr(event.date)})`];
  if (event.playerCount !== null) {
    head.push(`${event.playerCount} ${pluralFr(event.playerCount, 'joueur', 'joueurs')}`);
  }
  const deck = event.myDeck?.trim();
  if (deck) head.push(deck);
  lines.push(head.join(' · '));

  if (stats.roundsCounted > 0) {
    lines.push(
      `${formatRecord(stats.tally)} — ${formatPercentFr(stats.matchWinRate.value)} · Manches ${formatGames(
        stats.games
      )} (${formatPercentFr(stats.gameWinRate.value)})`
    );
  }

  const { dice } = stats;
  if (dice.rollsWithDie > 0) {
    const parts = [`Dé : ${dice.dieWon}/${dice.rollsWithDie}`];
    if (dice.whenDieWon.tally.played > 0) {
      parts.push(`sur dé gagné ${formatRecord(dice.whenDieWon.tally)}`);
    }
    if (dice.whenDieLost.tally.played > 0) {
      parts.push(`sur dé perdu ${formatRecord(dice.whenDieLost.tally)}`);
    }
    lines.push(parts.join(' · '));
  }

  const result = formatFinalResult(event.finalResult, event.finalStanding, event.playerCount);
  if (result) lines.push(`Résultat : ${result}`);

  return lines;
}

/**
 * La liste des rondes. Sur un YCS, chaque journée renseignée forme sa propre
 * section ; les rondes sans journée restent sous « RONDES », en tête.
 */
function roundSections(input: EventWithRounds, includeComments: boolean): string[][] {
  const ordered = input.rounds.slice().sort((a, b) => a.roundNumber - b.roundNumber);
  const dayOf = (round: Round) => (input.event.type === 'YCS' ? round.day : null);

  return ([null, 1, 2] as const).map((day) => {
    const rounds = ordered.filter((round) => dayOf(round) === day);
    if (rounds.length === 0) return [];
    const title = day === null ? 'RONDES' : `RONDES — J${day}`;
    return [title, ...rounds.map((round) => roundLine(round, includeComments))];
  });
}

/** Le résumé, ligne par ligne. Une chaîne vide représente une ligne de séparation. */
export function generateEventSummaryLines(
  input: EventWithRounds,
  options: SummaryOptions = {}
): string[] {
  const opts = { ...DEFAULTS, ...options };
  const stats = computeEventStats(input);

  if (opts.compact) return compactLines(input, stats);

  const sections: string[][] = [headerLines(input)];

  if (stats.roundsCounted > 0) {
    sections.push(balanceLines(stats));
    sections.push(diceLines(stats));
  } else if (input.rounds.length === 0) {
    sections.push(['Aucune ronde saisie.']);
  }

  if (opts.includeRounds) sections.push(...roundSections(input, opts.includeComments));

  if (opts.includeMatchups) sections.push(matchupLines(stats));
  if (opts.includeExpenses) sections.push(expenseLines(input));

  const notes = input.event.notes?.trim();
  if (opts.includeNotes && notes) sections.push(['NOTES', notes]);

  // Une seule ligne vide entre sections, et aucune section vide conservée.
  return sections
    .filter((section) => section.length > 0)
    .reduce<string[]>((acc, section, index) => {
      if (index > 0) acc.push('');
      return acc.concat(section);
    }, []);
}

export function generateEventSummary(
  input: EventWithRounds,
  options: SummaryOptions = {}
): string {
  return generateEventSummaryLines(input, options).join('\n');
}

/** Au-delà de cette longueur, le résumé est découpé (limite d'un message Discord). */
export const SUMMARY_SPLIT_THRESHOLD = 2000;
/** Taille maximale d'une partie une fois le résumé découpé. */
export const SUMMARY_PART_MAX_LENGTH = 1800;

export interface SplitSummaryOptions {
  /** Le texte n'est découpé que s'il dépasse cette longueur. */
  threshold?: number;
  /** Longueur maximale de chaque partie. */
  maxPartLength?: number;
}

/**
 * Coupe `line` en deux, la tête faisant au plus `room` caractères : de
 * préférence sur une espace, sinon net (sans casser une paire de substitution).
 */
function cutLine(line: string, room: number): [string, string] {
  let cut = line.lastIndexOf(' ', room);
  if (cut <= 0) {
    cut = room;
    const code = line.charCodeAt(cut - 1);
    if (cut > 1 && code >= 0xd800 && code <= 0xdbff) cut -= 1;
  }
  return [line.slice(0, cut).trimEnd(), line.slice(cut).trimStart()];
}

function trimBlankLines(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start] === '') start += 1;
  while (end > start && lines[end - 1] === '') end -= 1;
  return lines.slice(start, end);
}

/** En dessous de cette place restante, une ligne trop longue démarre une nouvelle partie. */
const MIN_ROOM_FOR_CUT = 200;

/**
 * Découpe un résumé trop long en plusieurs parties à envoyer l'une après
 * l'autre. Un texte d'au plus `threshold` caractères est renvoyé tel quel, en
 * une seule partie. Sinon chaque partie fait au plus `maxPartLength`
 * caractères ; la coupe se fait entre deux lignes, et un titre de section
 * n'est jamais laissé seul en bas d'une partie. Seule une ligne à elle seule
 * plus longue que `maxPartLength` (des notes, typiquement) est coupée en son
 * milieu.
 */
export function splitSummary(text: string, options: SplitSummaryOptions = {}): string[] {
  const threshold = options.threshold ?? SUMMARY_SPLIT_THRESHOLD;
  const max = Math.max(1, options.maxPartLength ?? SUMMARY_PART_MAX_LENGTH);

  if (text.length <= threshold) return [text];

  const parts: string[][] = [];
  let current: string[] = [];
  let currentLength = 0;

  const push = (line: string) => {
    currentLength = current.length === 0 ? line.length : currentLength + 1 + line.length;
    current.push(line);
  };
  const flush = (carry: string[] = []) => {
    parts.push(current);
    current = [];
    currentLength = 0;
    carry.forEach(push);
  };

  for (const line of text.split('\n')) {
    let rest = line;
    for (;;) {
      // Pas de ligne vide en tête de partie.
      if (current.length === 0 && rest === '') break;

      const room = current.length === 0 ? max : max - currentLength - 1;
      if (rest.length <= room) {
        push(rest);
        break;
      }

      // Ligne plus longue qu'une partie entière : on la coupe, en remplissant
      // d'abord la place restante si elle en vaut la peine.
      if (rest.length > max && (current.length === 0 || room >= MIN_ROOM_FOR_CUT)) {
        const [head, tail] = cutLine(rest, room);
        push(head);
        flush();
        rest = tail;
        if (rest === '') break;
        continue;
      }

      // La partie est pleine. Si elle se termine par un titre de section (ligne
      // précédée d'une ligne vide), le titre suit son contenu dans la suivante.
      const last = current[current.length - 1];
      const endsWithTitle =
        current.length >= 3 && last !== '' && current[current.length - 2] === '';
      const titleFits = rest.length > max || last.length + 1 + rest.length <= max;
      if (endsWithTitle && rest !== '' && titleFits) {
        current.pop();
        flush([last]);
      } else {
        flush();
      }
    }
  }
  if (current.length > 0) parts.push(current);

  return parts
    .map(trimBlankLines)
    .filter((part) => part.length > 0)
    .map((part) => part.join('\n'));
}
