import { describe, expect, it } from 'vitest';

import { NBSP } from '@/logic/format';
import { generateEventSummary, generateEventSummaryLines, splitSummary } from '@/logic/summary';
import { makeEvent, r, ycsLyon } from './fixtures';

/** Pourcentage avec l'espace insécable, sans avoir à écrire le caractère brut. */
const pct = (value: string) => `${value}${NBSP}%`;

describe('generateEventSummary — texte de référence', () => {
  it('produit exactement le descriptif attendu pour le YCS du plan', () => {
    const expected = [
      'YCS Lyon 2026 — dimanche 12 avril 2026',
      'Type : YCS · 987 joueurs',
      'Deck joué : Snake-Eye Fiendsmith',
      'Résultat final : Top 64 (37e / 987)',
      '',
      'BILAN',
      `Matchs : 5-2-1 en 8 rondes (dont 1 bye) — ${pct('62,5')}`,
      `Manches : 12-8 — ${pct('60,0')}`,
      "Meilleure série : 4 victoires d'affilée",
      '',
      'LANCER DE DÉ',
      `Dé gagné 4 fois sur 7 (${pct('57,1')})`,
      `• Quand je gagne le dé : 3-1 — ${pct('75,0')}`,
      `• Quand je perds le dé : 1-1-1 — ${pct('33,3')}`,
      '',
      'RONDES',
      'R1 — BYE (2-0)',
      'R2 — V 2-0 vs Ryzeal (🎲✅)',
      'R3 — V 2-1 vs Tenpai Dragon (🎲❌) · « top parfait en game 3 »',
      'R4 — V 2-1 vs Maliss (🎲✅)',
      'R5 — D 1-2 vs Snake-Eye Fiendsmith (🎲✅) · « miroir, side raté »',
      'R6 — N 1-1 vs Ryzeal (🎲❌) · « time out pendant la game 3 »',
      'R7 — D 0-2 vs Tenpai Dragon (🎲❌) · « Bystial + Droll, aucune chance »',
      'R8 — V 2-1 vs White Forest (🎲✅)',
    ];

    expect(generateEventSummaryLines(ycsLyon)).toEqual(expected);
    expect(generateEventSummary(ycsLyon)).toBe(expected.join('\n'));
  });

  it('est déterministe', () => {
    expect(generateEventSummary(ycsLyon)).toBe(generateEventSummary(ycsLyon));
  });
});

describe('generateEventSummary — mode compact', () => {
  it('tient en quatre lignes', () => {
    expect(generateEventSummaryLines(ycsLyon, { compact: true })).toEqual([
      'YCS Lyon 2026 (12/04/2026) · 987 joueurs · Snake-Eye Fiendsmith',
      `5-2-1 — ${pct('62,5')} · Manches 12-8 (${pct('60,0')})`,
      'Dé : 4/7 · sur dé gagné 3-1 · sur dé perdu 1-1-1',
      'Résultat : Top 64 (37e / 987)',
    ]);
  });
});

describe('generateEventSummary — sections omises', () => {
  it('n’affiche jamais « null » quand les champs optionnels sont vides', () => {
    const text = generateEventSummary(
      {
        event: makeEvent({ name: 'Locale', type: 'LOCALS', date: '2026-02-07' }),
        rounds: [r(1, true, 2, 0, 'Ryzeal')],
      },
      { includeExpenses: true }
    );

    expect(text).not.toContain('null');
    expect(text).not.toContain('undefined');
    expect(text).not.toContain('Deck joué');
    expect(text).not.toContain('Résultat final');
    expect(text).not.toContain('joueurs');
    expect(text).toContain('Type : Locale');
    expect(text).toContain('Événement non payé · Hébergement non payé · Transport non payé');
    expect(text).not.toContain('Transport :');
  });

  it('ne laisse aucune ligne vide en double ni en fin de texte', () => {
    const lines = generateEventSummaryLines(ycsLyon);

    expect(lines.at(0)).not.toBe('');
    expect(lines.at(-1)).not.toBe('');
    expect(lines.some((line, i) => line === '' && lines[i + 1] === '')).toBe(false);
  });

  it('n’inclut ni matchups ni frais par défaut', () => {
    const text = generateEventSummary(ycsLyon);

    expect(text).not.toContain('MATCHUPS');
    expect(text).not.toContain('FRAIS');
  });

  it('respecte les options de contenu', () => {
    const text = generateEventSummary(ycsLyon, { includeRounds: false });

    expect(text).not.toContain('RONDES');
    expect(text).toContain('BILAN');
  });

  it('réintroduit matchups et frais sur demande', () => {
    const text = generateEventSummary(ycsLyon, { includeMatchups: true, includeExpenses: true });

    expect(text).toContain(
      'Ryzeal 1-0-1 · Tenpai Dragon 1-1 · Maliss 1-0 · White Forest 1-0 · Snake-Eye Fiendsmith 0-1'
    );
    expect(text).toContain('Événement payé · Hébergement payé · Transport payé');
  });

  it('signale les défaites dues au tilt, avec leur raison', () => {
    const tilted = {
      ...ycsLyon,
      rounds: ycsLyon.rounds.map((round) =>
        round.roundNumber === 5
          ? { ...round, lostToTilt: true, tiltReason: 'jeu précipité après le time' }
          : round
      ),
    };
    const text = generateEventSummary(tilted);

    expect(text).toContain('Tilt : 1 défaite sur 2');
    expect(text).toContain(
      'R5 — D 1-2 vs Snake-Eye Fiendsmith (🎲✅) · tilt : jeu précipité après le time · « miroir, side raté »'
    );
  });

  it('masque les commentaires sur demande', () => {
    const text = generateEventSummary(ycsLyon, { includeComments: false });

    expect(text).toContain('R3 — V 2-1 vs Tenpai Dragon (🎲❌)');
    expect(text).not.toContain('top parfait en game 3');
  });

  it('ajoute les notes de l’event quand il y en a', () => {
    const text = generateEventSummary({
      ...ycsLyon,
      event: { ...ycsLyon.event, notes: 'Penser à side Droll la prochaine fois.' },
    });

    expect(text).toContain('NOTES');
    expect(text).toContain('Penser à side Droll la prochaine fois.');
  });
});

describe('generateEventSummary — cas dégénérés', () => {
  it('reste court et sans plantage pour un event sans ronde', () => {
    expect(
      generateEventSummaryLines({ event: makeEvent({ name: 'YCS à venir', type: 'YCS' }), rounds: [] })
    ).toEqual([
      'YCS à venir — jeudi 15 janvier 2026',
      'Type : YCS',
      '',
      'Aucune ronde saisie.',
    ]);
  });

  it('affiche les rondes en cours sans les compter au bilan', () => {
    const text = generateEventSummary({
      event: makeEvent({ name: 'Tournoi en cours' }),
      rounds: [r(1, true, 2, 0, 'Ryzeal'), r(2, null, 0, 0)],
    });

    expect(text).toContain('Matchs : 1-0 en 1 ronde —');
    expect(text).toContain('R2 — en cours');
  });

  it('omet la section dé quand aucun lancer n’est renseigné', () => {
    const text = generateEventSummary({
      event: makeEvent(),
      rounds: [r(1, null, 2, 0)],
    });

    expect(text).not.toContain('LANCER DE DÉ');
    expect(text).toContain('(dont 1 bye)');
  });

  it('omet la meilleure série en dessous de deux victoires', () => {
    const text = generateEventSummary({
      event: makeEvent(),
      rounds: [r(1, true, 2, 0, 'Ryzeal'), r(2, false, 0, 2, 'Maliss')],
    });

    expect(text).not.toContain('Meilleure série');
  });
});

describe('splitSummary — découpage des longs résumés', () => {
  const line = (label: string, length: number) => label + 'x'.repeat(length - label.length);

  it('renvoie le texte tel quel tant qu’il ne dépasse pas 2000 caractères', () => {
    const short = generateEventSummary(ycsLyon);
    expect(splitSummary(short)).toEqual([short]);

    const exactly2000 = Array.from({ length: 20 }, () => 'x'.repeat(99)).join('\n') + '\n';
    expect(exactly2000.length).toBe(2000);
    expect(splitSummary(exactly2000)).toEqual([exactly2000]);
  });

  it('découpe au-delà de 2000 caractères en parties d’au plus 1800', () => {
    const lines = Array.from({ length: 50 }, (_, i) => line(`R${i + 1} — `, 100));
    const text = lines.join('\n');
    expect(text.length).toBeGreaterThan(2000);

    const parts = splitSummary(text);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(part.length).toBeLessThanOrEqual(1800);
    // Aucune ligne perdue ni coupée.
    expect(parts.join('\n').split('\n')).toEqual(lines);
    // 17 lignes de 100 + 16 sauts = 1716 ; une 18e dépasserait 1800.
    expect(parts.map((p) => p.split('\n').length)).toEqual([17, 17, 16]);
  });

  it('ne laisse ni ligne vide en bordure ni titre orphelin en bas de partie', () => {
    const text = [
      ...Array.from({ length: 17 }, (_, i) => line(`A${i} `, 100)),
      '',
      'RONDES',
      ...Array.from({ length: 10 }, (_, i) => line(`B${i} `, 100)),
    ].join('\n');

    const parts = splitSummary(text);
    expect(parts).toHaveLength(2);
    expect(parts[0].endsWith('\n')).toBe(false);
    expect(parts[0].split('\n')).toHaveLength(17);
    expect(parts[1].startsWith('RONDES\nB0 ')).toBe(true);
  });

  it('coupe sur une espace une ligne plus longue qu’une partie', () => {
    const words = Array.from({ length: 500 }, (_, i) => `mot${i}`);
    const text = `NOTES\n${words.join(' ')}`;

    const parts = splitSummary(text);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(part.length).toBeLessThanOrEqual(1800);
    expect(parts.join(' ').split(/\s+/)).toEqual(['NOTES', ...words]);
  });

  it('coupe net une ligne sans espace, sans casser un emoji', () => {
    const text = '🙂'.repeat(1500); // 3000 unités UTF-16
    const parts = splitSummary(text);
    for (const part of parts) {
      expect(part.length).toBeLessThanOrEqual(1800);
      expect(part.length % 2).toBe(0);
    }
    expect(parts.join('')).toBe(text);
  });

  it('respecte des seuils personnalisés', () => {
    expect(splitSummary('aaa\nbbb\nccc', { threshold: 5, maxPartLength: 7 })).toEqual([
      'aaa\nbbb',
      'ccc',
    ]);
  });
});

describe('generateEventSummary — nom de l’adversaire', () => {
  const lineFor = (opponentName: string | null, opponentDeck: string | null) =>
    generateEventSummaryLines({
      event: makeEvent(),
      rounds: [{ ...r(1, true, 2, 0, opponentDeck), opponentName }],
    }).find((l) => l.startsWith('R1 '));

  it('affiche le nom devant le deck, ou seul', () => {
    expect(lineFor('Paul', 'Ryzeal')).toBe('R1 — V 2-0 vs Paul, Ryzeal (🎲✅)');
    expect(lineFor('Paul', null)).toBe('R1 — V 2-0 vs Paul (🎲✅)');
  });

  it('n’ajoute rien quand le champ est vide', () => {
    for (const empty of [null, '', '   ']) {
      expect(lineFor(empty, 'Ryzeal')).toBe('R1 — V 2-0 vs Ryzeal (🎲✅)');
      expect(lineFor(empty, null)).toBe('R1 — V 2-0 (🎲✅)');
    }
  });

  it('ne traite pas comme un bye une ronde dont l’adversaire est nommé', () => {
    const text = generateEventSummary({
      event: makeEvent(),
      rounds: [{ ...r(1, null, 2, 0), opponentName: 'Paul' }],
    });
    expect(text).toContain('vs Paul');
    expect(text).not.toContain('BYE');
  });
});

describe('generateEventSummary — journées d’un YCS', () => {
  const rounds = [
    { ...r(2, true, 2, 0, 'Maliss'), day: 2 as const },
    { ...r(1, true, 2, 0, 'Ryzeal'), day: 1 as const },
  ];

  it('liste les rondes par journée', () => {
    const lines = generateEventSummaryLines({ event: makeEvent({ type: 'YCS' }), rounds });
    expect(lines.slice(lines.indexOf('RONDES — J1'))).toEqual([
      'RONDES — J1',
      'R1 — V 2-0 vs Ryzeal (🎲✅)',
      '',
      'RONDES — J2',
      'R2 — V 2-0 vs Maliss (🎲✅)',
    ]);
  });

  it('ignore la journée hors YCS', () => {
    const lines = generateEventSummaryLines({ event: makeEvent({ type: 'LOCALS' }), rounds });
    expect(lines).toContain('RONDES');
    expect(lines.join('\n')).not.toContain('J1');
  });
});
