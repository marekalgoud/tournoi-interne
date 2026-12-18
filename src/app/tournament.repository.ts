import { Service } from '@angular/core';
import { Competitor, Match, SetScore, Tournament } from './tournament.model';

const STORAGE_KEY = 'badachaz.tournament.v1';
const ROSTER_DRAFT_KEY = 'badachaz.roster-draft.v1';

@Service()
export class TournamentRepository {
  load(): Tournament | null {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? this.validate(JSON.parse(raw) as unknown) : null;
  }

  save(tournament: Tournament): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tournament));
  }

  loadRoster(): string {
    return localStorage.getItem(ROSTER_DRAFT_KEY) ?? '';
  }

  saveRoster(roster: string): void {
    localStorage.setItem(ROSTER_DRAFT_KEY, roster);
  }

  clear(): void {
    localStorage.removeItem(ROSTER_DRAFT_KEY);
    localStorage.removeItem(STORAGE_KEY);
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
      !['swiss', 'pools'].includes(candidate.format ?? '') ||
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
    return {
      ...candidate,
      unassignedPlayers,
      matchDurationMinutes:
        candidate.matchDurationMinutes ?? (candidate.scoring === 'one-set' ? 8 : 20),
      plannedRounds:
        candidate.plannedRounds ?? Math.ceil(Math.log2(Math.max(2, candidate.entries.length))),
    } as Tournament;
  }
}
