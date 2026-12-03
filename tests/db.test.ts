import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { importAll, loadAll } from '@/db/backup.repo';
import {
  countEvents,
  deleteEvent,
  duplicateEvent,
  getEvent,
  insertEvent,
  listEvents,
  setPaymentFlag,
  updateEvent,
} from '@/db/events.repo';
import { MIGRATIONS, readSchemaVersion, SCHEMA_VERSION } from '@/db/migrations';
import {
  countRounds,
  deleteRound,
  insertRound,
  listRounds,
  nextRoundNumber,
  updateRound,
} from '@/db/rounds.repo';
import { buildBackup, parseBackup } from '@/logic/backup';
import type { EventDraft, RoundDraft } from '@/logic/types';
import { createTestDatabase, type TestDatabase } from './sqlite-adapter';

function draft(overrides: Partial<EventDraft> = {}): EventDraft {
  return {
    name: 'YCS Lyon 2026',
    type: 'YCS',
    date: '2026-04-12',
    playerCount: 987,
    finalResult: 'Top 64',
    finalStanding: 37,
    myDeck: 'Snake-Eye Fiendsmith',
    deckListUrl: null,
    deckListImage: null,
    paidEvent: false,
    paidAccommodation: false,
    paidTransport: false,
    transportName: 'SNCF TGV 8412',
    notes: null,
    ...overrides,
  };
}

function round(overrides: Partial<RoundDraft> = {}): RoundDraft {
  return {
    roundNumber: 1,
    day: null,
    diceWon: true,
    myWins: 2,
    oppWins: 1,
    opponentName: null,
    opponentDeck: 'Ryzeal',
    comment: null,
    lostToTilt: false,
    tiltReason: null,
    ...overrides,
  };
}

/** Compare des contenus d'events sans leurs identifiants, réattribués à l'import. */
function withoutIds(inputs: Awaited<ReturnType<typeof loadAll>>) {
  return inputs.map(({ event, rounds }) => {
    const { id: _eventId, ...eventContent } = event;
    return {
      event: eventContent,
      rounds: rounds.map(({ id: _id, eventId: _fk, ...roundContent }) => roundContent),
    };
  });
}

let harness: TestDatabase;

beforeEach(async () => {
  harness = await createTestDatabase();
});

afterEach(() => {
  harness.close();
});

describe('migrations', () => {
  it('crée le schéma et enregistre sa version', async () => {
    expect(await readSchemaVersion(harness.db)).toBe(SCHEMA_VERSION);
  });

  it('est idempotente : une seconde exécution ne change rien', async () => {
    const { migrate } = await import('@/db/migrations');
    await migrate(harness.db);

    expect(await readSchemaVersion(harness.db)).toBe(SCHEMA_VERSION);
    expect(await countEvents(harness.db)).toBe(0);
  });
});

describe('events', () => {
  it('crée, relit et modifie un event', async () => {
    const id = await insertEvent(harness.db, draft());
    const created = await getEvent(harness.db, id);

    expect(created).toMatchObject({
      name: 'YCS Lyon 2026',
      type: 'YCS',
      date: '2026-04-12',
      playerCount: 987,
      finalStanding: 37,
      myDeck: 'Snake-Eye Fiendsmith',
      paidEvent: false,
    });

    await updateEvent(harness.db, id, draft({ name: 'YCS Lyon 2026 — jour 2', paidEvent: true }));
    const updated = await getEvent(harness.db, id);

    expect(updated?.name).toBe('YCS Lyon 2026 — jour 2');
    expect(updated?.paidEvent).toBe(true);
  });

  it('convertit bien les booléens de paiement dans les deux sens', async () => {
    const id = await insertEvent(harness.db, draft());

    await setPaymentFlag(harness.db, id, 'paidTransport', true);
    expect((await getEvent(harness.db, id))?.paidTransport).toBe(true);

    await setPaymentFlag(harness.db, id, 'paidTransport', false);
    expect((await getEvent(harness.db, id))?.paidTransport).toBe(false);
  });

  it('normalise les noms de decks à l’écriture', async () => {
    const id = await insertEvent(harness.db, draft({ myDeck: '  Snake-Eye   Fiendsmith  ' }));
    expect((await getEvent(harness.db, id))?.myDeck).toBe('Snake-Eye Fiendsmith');
  });

  it('vide les champs texte laissés blancs plutôt que de stocker des espaces', async () => {
    const id = await insertEvent(harness.db, draft({ transportName: '   ', finalResult: '' }));
    const created = await getEvent(harness.db, id);

    expect(created?.transportName).toBeNull();
    expect(created?.finalResult).toBeNull();
  });

  it('trie les events du plus récent au plus ancien', async () => {
    await insertEvent(harness.db, draft({ name: 'Ancien', date: '2025-06-01' }));
    await insertEvent(harness.db, draft({ name: 'Récent', date: '2026-04-12' }));

    expect((await listEvents(harness.db)).map((e) => e.name)).toEqual(['Récent', 'Ancien']);
  });

  it('duplique un event sans ses rondes', async () => {
    const id = await insertEvent(harness.db, draft());
    await insertRound(harness.db, id, round());

    const copyId = await duplicateEvent(harness.db, id);

    expect(copyId).not.toBeNull();
    expect((await getEvent(harness.db, copyId!))?.name).toBe('YCS Lyon 2026 (copie)');
    expect(await listRounds(harness.db, copyId!)).toEqual([]);
  });

  it('ne fait rien, sans lever, sur un identifiant inexistant', async () => {
    await insertEvent(harness.db, draft());

    await expect(deleteEvent(harness.db, 4242)).resolves.toBeUndefined();
    expect(await countEvents(harness.db)).toBe(1);
  });

  it('ne supprime que les rondes de l’event visé', async () => {
    const target = await insertEvent(harness.db, draft({ name: 'À supprimer' }));
    await insertRound(harness.db, target, round({ roundNumber: 1 }));
    await insertRound(harness.db, target, round({ roundNumber: 2 }));

    const survivor = await insertEvent(harness.db, draft({ name: 'À conserver' }));
    await insertRound(harness.db, survivor, round({ roundNumber: 1 }));

    await deleteEvent(harness.db, target);

    // Le test de cascade ne porte que sur un seul event : lui seul ne pourrait
    // pas détecter un DELETE trop large.
    expect(await countEvents(harness.db)).toBe(1);
    expect(await countRounds(harness.db)).toBe(1);
    expect((await listRounds(harness.db, survivor)).map((r) => r.roundNumber)).toEqual([1]);
  });

  it('refuse un nom vide (contrainte CHECK)', async () => {
    await expect(insertEvent(harness.db, draft({ name: '   ' }))).rejects.toThrow();
  });

  it('refuse une date qui n’est pas au format ISO (contrainte CHECK)', async () => {
    await expect(insertEvent(harness.db, draft({ date: '12/04/2026' }))).rejects.toThrow();
  });
});

describe('rounds', () => {
  it('propose le bon numéro de ronde suivant', async () => {
    const eventId = await insertEvent(harness.db, draft());

    expect(await nextRoundNumber(harness.db, eventId)).toBe(1);
    await insertRound(harness.db, eventId, round({ roundNumber: 1 }));
    expect(await nextRoundNumber(harness.db, eventId)).toBe(2);
  });

  it('stocke le score en deux entiers et le dé en booléen nullable', async () => {
    const eventId = await insertEvent(harness.db, draft());
    await insertRound(harness.db, eventId, round({ roundNumber: 1, diceWon: null, myWins: 2, oppWins: 0 }));
    await insertRound(harness.db, eventId, round({ roundNumber: 2, diceWon: false, myWins: 1, oppWins: 2 }));

    const rounds = await listRounds(harness.db, eventId);

    expect(rounds[0]).toMatchObject({ diceWon: null, myWins: 2, oppWins: 0 });
    expect(rounds[1]).toMatchObject({ diceWon: false, myWins: 1, oppWins: 2 });
  });

  it('refuse un score hors bornes (contrainte CHECK)', async () => {
    const eventId = await insertEvent(harness.db, draft());
    await expect(
      insertRound(harness.db, eventId, round({ myWins: 9 }))
    ).rejects.toThrow();
  });

  it('refuse deux rondes avec le même numéro sur un event (contrainte UNIQUE)', async () => {
    const eventId = await insertEvent(harness.db, draft());
    await insertRound(harness.db, eventId, round({ roundNumber: 1 }));

    await expect(insertRound(harness.db, eventId, round({ roundNumber: 1 }))).rejects.toThrow();
  });

  it('autorise le même numéro sur deux events différents', async () => {
    const first = await insertEvent(harness.db, draft({ name: 'A' }));
    const second = await insertEvent(harness.db, draft({ name: 'B' }));

    await insertRound(harness.db, first, round({ roundNumber: 1 }));
    await expect(insertRound(harness.db, second, round({ roundNumber: 1 }))).resolves.toBeTypeOf(
      'number'
    );
  });

  it('modifie une ronde existante', async () => {
    const eventId = await insertEvent(harness.db, draft());
    const roundId = await insertRound(harness.db, eventId, round());

    await updateRound(harness.db, roundId, round({ myWins: 0, oppWins: 2, comment: 'Bystial + Droll' }));
    const [updated] = await listRounds(harness.db, eventId);

    expect(updated).toMatchObject({ myWins: 0, oppWins: 2, comment: 'Bystial + Droll' });
  });

  it('renumérote sans trou après la suppression d’une ronde du milieu', async () => {
    const eventId = await insertEvent(harness.db, draft());
    for (let n = 1; n <= 5; n++) {
      await insertRound(harness.db, eventId, round({ roundNumber: n }));
    }

    const rounds = await listRounds(harness.db, eventId);
    await deleteRound(harness.db, rounds[2].id); // la ronde 3

    // C'est ici que la renumérotation naïve violerait UNIQUE(event_id, round_number).
    expect((await listRounds(harness.db, eventId)).map((r) => r.roundNumber)).toEqual([1, 2, 3, 4]);
  });

  it('supprime les rondes en cascade avec leur event', async () => {
    const eventId = await insertEvent(harness.db, draft());
    await insertRound(harness.db, eventId, round({ roundNumber: 1 }));
    await insertRound(harness.db, eventId, round({ roundNumber: 2 }));

    expect(await countRounds(harness.db)).toBe(2);

    await deleteEvent(harness.db, eventId);

    // Valide `ON DELETE CASCADE`, donc que `PRAGMA foreign_keys = ON` a bien
    // été posé sur la connexion par migrate().
    expect(await countRounds(harness.db)).toBe(0);
    expect(await countEvents(harness.db)).toBe(0);
  });
});

describe('export / import', () => {
  async function seed() {
    const first = await insertEvent(harness.db, draft({ name: 'YCS Lyon 2026', date: '2026-04-12' }));
    await insertRound(harness.db, first, round({ roundNumber: 1, diceWon: null, myWins: 2, oppWins: 0, opponentDeck: null }));
    await insertRound(harness.db, first, round({ roundNumber: 2, diceWon: true, myWins: 2, oppWins: 1 }));

    const second = await insertEvent(harness.db, draft({ name: 'Locale', type: 'LOCALS', date: '2026-01-10' }));
    await insertRound(harness.db, second, round({ roundNumber: 1, diceWon: false, myWins: 0, oppWins: 2 }));
  }

  it('recharge tout, events et rondes rattachées', async () => {
    await seed();
    const all = await loadAll(harness.db);

    expect(all).toHaveLength(2);
    expect(all[0].event.name).toBe('YCS Lyon 2026'); // le plus récent d'abord
    expect(all[0].rounds.map((r) => r.roundNumber)).toEqual([1, 2]);
    expect(all[1].rounds).toHaveLength(1);
  });

  it('restaure exactement les données après un aller-retour complet', async () => {
    await seed();
    const before = await loadAll(harness.db);
    const file = buildBackup(before, '2026-09-07T15:30:00.000Z');

    // Le scénario réel : app désinstallée puis réinstallée.
    await harness.db.runAsync('DELETE FROM rounds');
    await harness.db.runAsync('DELETE FROM events');

    const parsed = parseBackup(JSON.parse(JSON.stringify(file)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    await importAll(harness.db, parsed.backup.data, 'replace');
    const after = await loadAll(harness.db);

    // Les identifiants sont volontairement réattribués à l'import ; c'est le
    // contenu qui doit être identique.
    expect(withoutIds(after)).toEqual(withoutIds(before));
  });

  it('ajoute sans conflit d’identifiant en réimportant le même fichier', async () => {
    await seed();
    const snapshot = await loadAll(harness.db);

    await importAll(harness.db, snapshot, 'append');

    expect(await countEvents(harness.db)).toBe(4);
    expect(await countRounds(harness.db)).toBe(6);

    // Les nouveaux events ont bien leurs propres identifiants.
    const ids = (await listEvents(harness.db)).map((e) => e.id);
    expect(new Set(ids).size).toBe(4);
  });

  it('remplace tout en une transaction', async () => {
    await seed();
    const imported = [
      {
        event: { ...draft({ name: 'Importé', type: 'OTS' as const }), id: 42 },
        rounds: [],
      },
    ];

    await importAll(harness.db, imported, 'replace');

    const all = await loadAll(harness.db);
    expect(all).toHaveLength(1);
    expect(all[0].event.name).toBe('Importé');
    expect(all[0].event.id).not.toBe(42); // identifiant réattribué
    expect(await countRounds(harness.db)).toBe(0);
  });
});

describe('migration 2 — lien de liste et tilt', () => {
  it('met à niveau une base v1 sans toucher aux données existantes', () => {
    const raw = new DatabaseSync(':memory:');
    raw.exec('PRAGMA foreign_keys = ON;');
    raw.exec(MIGRATIONS[0].up);
    raw.exec("INSERT INTO events (name, type, date) VALUES ('Ancien', 'LOCALS', '2025-01-01')");
    raw.exec('INSERT INTO rounds (event_id, round_number, my_wins, opp_wins) VALUES (1, 1, 0, 2)');

    raw.exec(MIGRATIONS[1].up);

    expect(raw.prepare('SELECT deck_list_url FROM events').get()).toEqual({ deck_list_url: null });
    expect(raw.prepare('SELECT lost_to_tilt, tilt_reason FROM rounds').get()).toEqual({
      lost_to_tilt: 0,
      tilt_reason: null,
    });
    raw.close();
  });

  it('refuse une valeur de tilt hors 0/1', () => {
    const raw = new DatabaseSync(':memory:');
    raw.exec(MIGRATIONS[0].up);
    raw.exec(MIGRATIONS[1].up);
    raw.exec("INSERT INTO events (name, type, date) VALUES ('E', 'LOCALS', '2025-01-01')");

    expect(() =>
      raw.exec('INSERT INTO rounds (event_id, round_number, lost_to_tilt) VALUES (1, 1, 2)')
    ).toThrow();
    raw.close();
  });
});

describe('lien de liste', () => {
  it('se relit tel quel et se vide avec une chaîne blanche', async () => {
    const id = await insertEvent(harness.db, draft({ deckListUrl: 'https://example.com/liste/42' }));
    expect((await getEvent(harness.db, id))?.deckListUrl).toBe('https://example.com/liste/42');

    await updateEvent(harness.db, id, draft({ deckListUrl: '   ' }));
    expect((await getEvent(harness.db, id))?.deckListUrl).toBeNull();
  });

  it('suit l’event dupliqué', async () => {
    const id = await insertEvent(harness.db, draft({ deckListUrl: 'https://example.com/l' }));
    const copyId = await duplicateEvent(harness.db, id);

    expect((await getEvent(harness.db, copyId!))?.deckListUrl).toBe('https://example.com/l');
  });
});

describe('tilt', () => {
  it('enregistre le tilt et son explication sur une défaite', async () => {
    const eventId = await insertEvent(harness.db, draft());
    await insertRound(
      harness.db,
      eventId,
      round({ myWins: 0, oppWins: 2, lostToTilt: true, tiltReason: '  jeu précipité ' })
    );

    const [saved] = await listRounds(harness.db, eventId);
    expect(saved.lostToTilt).toBe(true);
    expect(saved.tiltReason).toBe('jeu précipité');
  });

  it('efface le tilt quand le score n’est plus une défaite', async () => {
    const eventId = await insertEvent(harness.db, draft());
    const roundId = await insertRound(
      harness.db,
      eventId,
      round({ myWins: 0, oppWins: 2, lostToTilt: true, tiltReason: 'fatigue' })
    );

    await updateRound(
      harness.db,
      roundId,
      round({ myWins: 2, oppWins: 1, lostToTilt: true, tiltReason: 'fatigue' })
    );

    const [saved] = await listRounds(harness.db, eventId);
    expect(saved.lostToTilt).toBe(false);
    expect(saved.tiltReason).toBeNull();
  });

  it('survit à un aller-retour de sauvegarde', async () => {
    const eventId = await insertEvent(harness.db, draft({ deckListUrl: 'https://example.com/l' }));
    await insertRound(
      harness.db,
      eventId,
      round({ myWins: 0, oppWins: 2, lostToTilt: true, tiltReason: 'fatigue' })
    );
    const before = await loadAll(harness.db);

    const parsed = parseBackup(JSON.stringify(buildBackup(before, '2026-04-12T10:00:00.000Z')));
    if (!parsed.ok) throw new Error(parsed.error);
    await importAll(harness.db, parsed.backup.data, 'replace');

    expect(withoutIds(await loadAll(harness.db))).toEqual(withoutIds(before));
  });
});

describe('nom de l’adversaire', () => {
  it('est enregistré, nettoyé, effaçable et conservé par la sauvegarde', async () => {
    const eventId = await insertEvent(harness.db, draft());
    const id = await insertRound(harness.db, eventId, round({ opponentName: '  Paul ' }));
    expect((await listRounds(harness.db, eventId))[0].opponentName).toBe('Paul');

    const backup = buildBackup(await loadAll(harness.db), '2026-12-03');
    const parsed = parseBackup(JSON.stringify(backup));
    if (!parsed.ok) throw new Error(parsed.error);
    await importAll(harness.db, parsed.backup.data, 'replace');
    const [imported] = await loadAll(harness.db);
    expect(imported.rounds[0].opponentName).toBe('Paul');

    await updateRound(harness.db, imported.rounds[0].id, round({ opponentName: '   ' }));
    expect((await listRounds(harness.db, imported.event.id))[0].opponentName).toBeNull();
    expect(id).toBeGreaterThan(0);
  });
});

describe('journée J1 / J2', () => {
  it('est enregistrée, modifiable et conservée par la sauvegarde', async () => {
    const eventId = await insertEvent(harness.db, draft());
    const id = await insertRound(harness.db, eventId, round({ day: 1 }));
    await updateRound(harness.db, id, round({ day: 2 }));
    expect((await listRounds(harness.db, eventId))[0].day).toBe(2);

    const backup = buildBackup(await loadAll(harness.db), '2026-12-03');
    const parsed = parseBackup(JSON.stringify(backup));
    if (!parsed.ok) throw new Error(parsed.error);
    await importAll(harness.db, parsed.backup.data, 'replace');
    expect((await loadAll(harness.db))[0].rounds[0].day).toBe(2);
  });
});

describe('image de la liste', () => {
  it('est enregistrée, conservée par la sauvegarde puis retirable', async () => {
    const image = 'data:image/jpeg;base64,/9j/4AAQ==';
    const id = await insertEvent(harness.db, draft({ deckListImage: image }));
    expect((await getEvent(harness.db, id))?.deckListImage).toBe(image);

    const backup = buildBackup(await loadAll(harness.db), '2026-12-03');
    const parsed = parseBackup(JSON.stringify(backup));
    if (!parsed.ok) throw new Error(parsed.error);
    await importAll(harness.db, parsed.backup.data, 'replace');
    const [{ event }] = await loadAll(harness.db);
    expect(event.deckListImage).toBe(image);

    await updateEvent(harness.db, event.id, draft({ deckListImage: null }));
    expect((await getEvent(harness.db, event.id))?.deckListImage).toBeNull();
  });
});
