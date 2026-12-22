import { Service } from '@angular/core';
import {
  Competitor,
  Match,
  PLAYER_LEVELS,
  PlayerLevelAssignment,
  SetScore,
  Tournament,
} from './tournament.model';

const LEGACY_STORAGE_KEY = 'badachaz.tournament.v1';
const STORAGE_KEY = 'badachaz.tournaments.v1';
const ROSTER_DRAFT_KEY = 'badachaz.roster-draft.v1';
const ROSTER_LEVELS_KEY = 'badachaz.roster-levels.v1';

interface TournamentCollection {
  tournaments: Tournament[];
  activeId: string | null;
}

export class ConcurrentTournamentUpdateError extends Error {
  constructor() {
    super('Les tournois ont été modifiés dans un autre onglet.');
  }
}

@Service()
export class TournamentRepository {
  private lastRead: string | null = null;

  load(): TournamentCollection {
    const raw = localStorage.getItem(STORAGE_KEY);
    this.lastRead = raw;
    if (raw !== null) {
      const value: unknown = JSON.parse(raw);
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error('Liste de tournois invalide.');
      }
      const collection = value as Partial<TournamentCollection>;
      if (!Array.isArray(collection.tournaments)) throw new Error('Liste de tournois invalide.');
      const tournaments = collection.tournaments.map((tournament) => this.validate(tournament));
      const ids = new Set(tournaments.map((tournament) => tournament.id));
      if (
        ids.size !== tournaments.length ||
        (collection.activeId !== null &&
          (typeof collection.activeId !== 'string' || !ids.has(collection.activeId)))
      ) {
        throw new Error('Sélection de tournoi invalide.');
      }
      return { tournaments, activeId: collection.activeId };
    }

    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy === null) return { tournaments: [], activeId: null };
    const tournament = this.validate(JSON.parse(legacy) as unknown);
    const collection = { tournaments: [tournament], activeId: tournament.id };
    this.save(collection);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    return collection;
  }

  save(collection: TournamentCollection): void {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current !== this.lastRead) throw new ConcurrentTournamentUpdateError();
    const serialized = JSON.stringify(collection);
    if (serialized !== current) localStorage.setItem(STORAGE_KEY, serialized);
    this.lastRead = serialized;
  }

  loadRoster(): string {
    return localStorage.getItem(ROSTER_DRAFT_KEY) ?? '';
  }

  saveRoster(roster: string): void {
    localStorage.setItem(ROSTER_DRAFT_KEY, roster);
  }

  loadRosterLevels(): PlayerLevelAssignment[] {
    const raw = localStorage.getItem(ROSTER_LEVELS_KEY);
    return raw === null ? [] : this.validatePlayerLevels(JSON.parse(raw) as unknown);
  }

  saveRosterLevels(levels: PlayerLevelAssignment[]): void {
    localStorage.setItem(ROSTER_LEVELS_KEY, JSON.stringify(levels));
  }

  private validatePlayerLevels(value: unknown): PlayerLevelAssignment[] {
    if (!Array.isArray(value)) throw new Error('Niveaux des joueurs invalides.');
    const names = new Set<string>();
    for (const assignment of value) {
      if (typeof assignment !== 'object' || assignment === null || Array.isArray(assignment)) {
        throw new Error('Niveau de joueur invalide.');
      }
      const item = assignment as Partial<PlayerLevelAssignment>;
      if (
        typeof item.name !== 'string' ||
        !item.name.trim() ||
        /[\r\n]/.test(item.name) ||
        item.level === undefined ||
        !PLAYER_LEVELS.includes(item.level)
      ) {
        throw new Error('Niveau de joueur invalide.');
      }
      const key = item.name.trim().toLocaleLowerCase();
      if (names.has(key)) throw new Error('Niveaux de joueur en doublon.');
      names.add(key);
    }
    return value as PlayerLevelAssignment[];
  }

  validate(value: unknown): Tournament {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error('Données de tournoi absentes.');
    }
    const candidate = value as Partial<Tournament>;
    const isEntry = (entry: unknown): entry is Competitor => {
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return false;
      const item = entry as Partial<Competitor>;
      return (
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        Array.isArray(item.members) &&
        item.members.every((member) => typeof member === 'string') &&
        Number.isInteger(item.pool) &&
        (item.pool ?? 0) > 0
      );
    };
    const isScore = (score: unknown): score is SetScore => {
      if (typeof score !== 'object' || score === null || Array.isArray(score)) return false;
      const item = score as Partial<SetScore>;
      return (
        (item.a === null || (Number.isInteger(item.a) && (item.a ?? -1) >= 0)) &&
        (item.b === null || (Number.isInteger(item.b) && (item.b ?? -1) >= 0))
      );
    };
    const isMatch = (match: unknown): match is Match => {
      if (typeof match !== 'object' || match === null || Array.isArray(match)) return false;
      const item = match as Partial<Match>;
      return (
        typeof item.id === 'string' &&
        Number.isInteger(item.round) &&
        (item.round ?? 0) > 0 &&
        typeof item.a === 'string' &&
        typeof item.b === 'string' &&
        Number.isInteger(item.pool) &&
        (item.pool ?? 0) > 0 &&
        ['waiting', 'playing', 'done'].includes(item.status ?? '') &&
        Array.isArray(item.sets) &&
        item.sets.length > 0 &&
        item.sets.every(isScore) &&
        (item.eventType === undefined || typeof item.eventType === 'string') &&
        (item.court === undefined || (Number.isInteger(item.court) && item.court > 0))
      );
    };
    if (
      typeof candidate.id !== 'string' ||
      typeof candidate.name !== 'string' ||
      !candidate.name.trim() ||
      !Number.isInteger(candidate.courts) ||
      (candidate.courts ?? 0) < 1 ||
      !Number.isInteger(candidate.poolCount) ||
      (candidate.poolCount ?? 0) < 1 ||
      !Number.isInteger(candidate.round) ||
      (candidate.round ?? -1) < 0 ||
      !Array.isArray(candidate.entries) ||
      (candidate.entries.length < 2 && candidate.status !== 'setup') ||
      !candidate.entries.every(isEntry) ||
      (candidate.unassignedPlayers !== undefined &&
        (!Array.isArray(candidate.unassignedPlayers) ||
          !candidate.unassignedPlayers.every(
            (player) => typeof player === 'string' && !!player.trim() && !/[\r\n]/.test(player),
          ))) ||
      !Array.isArray(candidate.matches) ||
      !candidate.matches.every(isMatch) ||
      !Array.isArray(candidate.teamEvents) ||
      !candidate.teamEvents.every((event) => typeof event === 'string') ||
      !Array.isArray(candidate.byeIds) ||
      !candidate.byeIds.every((id) => typeof id === 'string') ||
      !['simple', 'double', 'team'].includes(candidate.mode ?? '') ||
      !['swiss', 'pools', 'salad'].includes(candidate.format ?? '') ||
      !['one-set', 'sets', 'time'].includes(candidate.scoring ?? '') ||
      (candidate.matchDurationMinutes !== undefined &&
        (!Number.isInteger(candidate.matchDurationMinutes) ||
          candidate.matchDurationMinutes < 1 ||
          candidate.matchDurationMinutes > 180)) ||
      (candidate.plannedRounds !== undefined &&
        (!Number.isInteger(candidate.plannedRounds) ||
          candidate.plannedRounds < 1 ||
          candidate.plannedRounds > 30)) ||
      !['setup', 'running', 'finished'].includes(candidate.status ?? '')
    ) {
      throw new Error('Format de sauvegarde invalide.');
    }
    const entryIds = new Set(candidate.entries.map((entry) => entry.id));
    if (candidate.matches.some((match) => !entryIds.has(match.a) || !entryIds.has(match.b))) {
      throw new Error('Une rencontre référence un participant inconnu.');
    }
    if (candidate.format === 'salad') {
      if (candidate.mode !== 'double' || candidate.scoring !== 'time' ||
          candidate.entries.some((entry) => entry.members.length !== 1) ||
          candidate.matches.some((match) =>
            !match.partnerA || !match.partnerB ||
            !entryIds.has(match.partnerA) || !entryIds.has(match.partnerB) ||
            new Set([match.a, match.b, match.partnerA, match.partnerB]).size !== 4
          ) || candidate.byeIds.some((id) => !entryIds.has(id))) {
        throw new Error('Tournoi salade invalide.');
      }
    }
    const unassignedPlayers = candidate.unassignedPlayers ?? [];
    const unassignedNames = unassignedPlayers.map((player) => player.trim().toLocaleLowerCase());
    const assignedNames = new Set(
      candidate.entries.flatMap((entry) =>
        entry.members.map((member) => member.trim().toLocaleLowerCase()),
      ),
    );
    if (
      new Set(unassignedNames).size !== unassignedNames.length ||
      unassignedNames.some((player) => assignedNames.has(player))
    ) {
      throw new Error('La liste des joueurs disponibles contient un doublon.');
    }
    const playerLevels =
      candidate.playerLevels === undefined ? [] : this.validatePlayerLevels(candidate.playerLevels);
    const playerNames = new Set([...assignedNames, ...unassignedNames]);
    if (playerLevels.some((item) => !playerNames.has(item.name.trim().toLocaleLowerCase()))) {
      throw new Error('Un niveau référence un joueur inconnu.');
    }
    return {
      ...candidate,
      unassignedPlayers,
      playerLevels,
      matchDurationMinutes:
        candidate.matchDurationMinutes ?? (candidate.scoring === 'one-set' ? 8 : 20),
      plannedRounds:
        candidate.plannedRounds ?? Math.ceil(Math.log2(Math.max(2, candidate.entries.length))),
    } as Tournament;
  }
}
