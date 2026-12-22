import { Service } from '@angular/core';
import {
  Competitor,
  Match,
  MAX_POOL_SIZE,
  PlayerLevel,
  PlayerLevelAssignment,
  ScoringMode,
  SetScore,
  Standing,
  Tournament,
  TournamentMode,
} from './tournament.model';

@Service()
export class TournamentRules {
  createPoolMatches(tournament: Tournament): Match[] {
    const pairs: { a: Competitor; b: Competitor; pool: number }[] = [];
    for (let pool = 1; pool <= tournament.poolCount; pool++) {
      const entries = tournament.entries.filter((entry) => entry.pool === pool);
      for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
          pairs.push({ a: entries[i], b: entries[j], pool });
        }
      }
    }
    return this.expandPairs(tournament, pairs, 1);
  }

  withPoolDistribution(
    tournament: Tournament,
    entries: Competitor[],
  ): Pick<Tournament, 'entries' | 'poolCount'> {
    if (tournament.format !== 'pools') return { entries, poolCount: 1 };
    const poolCount = Math.max(1, Math.ceil(entries.length / MAX_POOL_SIZE));
    if (poolCount === tournament.poolCount) {
      const existingIds = new Set(tournament.entries.map((entry) => entry.id));
      const counts = Array.from({ length: poolCount }, () => 0);
      entries.forEach((entry) => {
        if (existingIds.has(entry.id)) counts[entry.pool - 1]++;
      });
      return {
        poolCount,
        entries: entries.map((entry) => {
          if (existingIds.has(entry.id)) return entry;
          const pool = counts.indexOf(Math.min(...counts)) + 1;
          counts[pool - 1]++;
          return { ...entry, pool };
        }),
      };
    }
    return {
      entries: this.distributeEntries(entries, poolCount),
      poolCount,
    };
  }

  distributeEntries(entries: Competitor[], poolCount: number): Competitor[] {
    const baseSize = Math.floor(entries.length / poolCount);
    const largerPoolCount = entries.length % poolCount;
    const poolSizes = Array.from(
      { length: poolCount },
      (_, index) => baseSize + (index < largerPoolCount ? 1 : 0),
    );
    let pool = 1;
    let assignedToPool = 0;
    return entries.map((entry) => {
      while (pool < poolCount && assignedToPool >= poolSizes[pool - 1]) {
        pool++;
        assignedToPool = 0;
      }
      assignedToPool++;
      return { ...entry, pool };
    });
  }

  expandPairs(
    tournament: Tournament,
    pairs: { a: Competitor; b: Competitor; pool?: number }[],
    round: number,
  ): Match[] {
    const matches: Match[] = [];
    for (const pair of pairs) {
      const eventTypes = tournament.mode === 'team' ? tournament.teamEvents : [undefined];
      for (const eventType of eventTypes) {
        matches.push({
          id: this.id(),
          round,
          a: pair.a.id,
          b: pair.b.id,
          pool: pair.pool ?? pair.a.pool,
          eventType,
          status: 'waiting',
          sets: [{ a: null, b: null }],
        });
      }
    }
    return matches;
  }

  createSaladRound(tournament: Tournament, round: number): { matches: Match[]; rested: string[] } {
    const restCounts = new Map<string, number>();
    for (const id of tournament.byeIds) restCounts.set(id, (restCounts.get(id) ?? 0) + 1);
    const ordered = this.shuffle(tournament.entries).sort(
      (a, b) => (restCounts.get(b.id) ?? 0) - (restCounts.get(a.id) ?? 0),
    );
    const playingCount = Math.floor(ordered.length / 4) * 4;
    const playing = this.shuffle(ordered.slice(0, playingCount));
    const matches: Match[] = [];
    for (let index = 0; index < playing.length; index += 4) {
      matches.push({
        id: this.id(), round, a: playing[index].id, partnerA: playing[index + 1].id,
        b: playing[index + 2].id, partnerB: playing[index + 3].id,
        pool: 1, status: 'waiting', sets: [{ a: null, b: null }],
      });
    }
    return { matches, rested: ordered.slice(playingCount).map((entry) => entry.id) };
  }

  pairSwiss(entries: Competitor[], played: Set<string>): { a: Competitor; b: Competitor }[] {
    const remaining = [...entries];
    const pairs: { a: Competitor; b: Competitor }[] = [];
    while (remaining.length >= 2) {
      const a = remaining.shift()!;
      let opponentIndex = remaining.findIndex(
        (candidate) => !played.has(this.meetingKey(a.id, candidate.id)),
      );
      if (opponentIndex < 0) opponentIndex = 0;
      const [b] = remaining.splice(opponentIndex, 1);
      pairs.push({ a, b });
    }
    return pairs;
  }

  priorMeetingKeys(matches: Match[]): Set<string> {
    return new Set(matches.map((match) => this.meetingKey(match.a, match.b)));
  }

  meetingKey(a: string, b: string): string {
    return [a, b].sort().join(':');
  }

  countSetWins(sets: SetScore[]): { a: number; b: number } {
    return sets.reduce<{ a: number; b: number }>(
      (wins, set) => {
        const winner = this.setWinner(set);
        if (winner) wins[winner]++;
        return wins;
      },
      { a: 0, b: 0 },
    );
  }

  estimateSwissWaves(entries: number, eventCount: number, courts: number): number {
    if (entries < 2) return 0;
    const matchesPerRound = Math.floor(entries / 2) * eventCount;
    return Math.max(Math.ceil(matchesPerRound / courts), eventCount);
  }

  estimatePoolWaves(
    poolSizes: number[],
    eventCount: number,
    courts: number,
    totalMatches: number,
  ): number {
    const playerConstraint = Math.max(
      0,
      ...poolSizes.map((size) => (size % 2 === 0 ? size - 1 : size) * eventCount),
    );
    return Math.max(Math.ceil(totalMatches / courts), playerConstraint);
  }

  setWinner(set: SetScore): 'a' | 'b' | null {
    if (
      set.a === null ||
      set.a === undefined ||
      set.b === null ||
      set.b === undefined ||
      set.a === set.b
    ) {
      return null;
    }
    return set.a > set.b ? 'a' : 'b';
  }

  groupPlayers(players: string[], size: number, prefix = ''): Competitor[] {
    const groups: Competitor[] = [];
    for (let index = 0; index < players.length; index += size) {
      const members = players.slice(index, index + size);
      const name = prefix ? `${prefix} ${groups.length + 1}` : members.join(' / ');
      groups.push(this.makeEntry(name, members, 1));
    }
    return groups;
  }

  playerLevel(assignments: readonly PlayerLevelAssignment[], name: string): PlayerLevel | null {
    const key = name.trim().toLocaleLowerCase();
    return assignments.find((item) => item.name.trim().toLocaleLowerCase() === key)?.level ?? null;
  }

  withPlayerLevel(
    assignments: readonly PlayerLevelAssignment[],
    name: string,
    level: PlayerLevel | null,
  ): PlayerLevelAssignment[] {
    const key = name.trim().toLocaleLowerCase();
    const remaining = assignments.filter((item) => item.name.trim().toLocaleLowerCase() !== key);
    return level === null ? remaining : [...remaining, { name, level }];
  }

  balancedPlayers(
    players: string[],
    groupSize: number,
    assignments: readonly PlayerLevelAssignment[],
  ): string[] {
    const groups = Array.from({ length: players.length / groupSize }, () => ({
      members: [] as string[],
      total: 0,
    }));
    const sorted = this.shuffle(players).sort(
      (a, b) => (this.playerLevel(assignments, b) ?? 3) - (this.playerLevel(assignments, a) ?? 3),
    );
    for (const player of sorted) {
      const available = groups.filter((group) => group.members.length < groupSize);
      const lowest = Math.min(...available.map((group) => group.total));
      const candidates = available.filter((group) => group.total === lowest);
      const group = candidates[Math.floor(Math.random() * candidates.length)];
      group.members.push(player);
      group.total += this.playerLevel(assignments, player) ?? 3;
    }
    return groups.flatMap((group) => group.members);
  }

  makeEntry(name: string, members: string[], pool: number): Competitor {
    return { id: this.id(), name, members, pool };
  }

  withMembers(mode: TournamentMode, entry: Competitor, members: string[]): Competitor {
    return {
      ...entry,
      members,
      name: mode === 'double' ? members.join(' / ') || 'Paire vide' : entry.name,
    };
  }

  uniqueNames(text: string): string[] {
    const names = text
      .split(/\r?\n/)
      .map((name) => name.trim())
      .filter(Boolean);
    return [...new Map(names.map((name) => [name.toLocaleLowerCase(), name])).values()];
  }

  shuffle<T>(items: T[]): T[] {
    const shuffled = [...items];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const swap = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
    }
    return shuffled;
  }

  id(): string {
    return (
      globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
  }

  slug(value: string): string {
    return (
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'tournoi'
    );
  }

  matchWinner(match: Match, scoring: ScoringMode): 'a' | 'b' | null {
    if (scoring === 'time') {
      const set = match.sets[0];
      if (
        set?.a === null ||
        set?.a === undefined ||
        set.b === null ||
        set.b === undefined ||
        set.a === set.b
      ) {
        return null;
      }
      return set.a > set.b ? 'a' : 'b';
    }
    if (scoring === 'one-set') return this.setWinner(match.sets[0]);
    const wins = this.countSetWins(match.sets);
    return wins.a >= 2 ? 'a' : wins.b >= 2 ? 'b' : null;
  }

  calculateStandings(tournament: Tournament, entries: Competitor[]): Standing[] {
    const rows = new Map(
      entries.map((entry) => [
        entry.id,
        {
          entry,
          played: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          byes: tournament.byeIds.filter((id) => id === entry.id).length,
          sets: 0,
          setsAgainst: 0,
          points: 0,
          pointsAgainst: 0,
        } satisfies Standing,
      ]),
    );
    for (const match of tournament.matches) {
      if (match.status !== 'done') continue;
      if (tournament.format === 'salad') {
        const winner = this.matchWinner(match, tournament.scoring);
        for (const [ids, side] of [
          [[match.a, match.partnerA], 'a'],
          [[match.b, match.partnerB], 'b'],
        ] as const) {
          for (const id of ids) {
            const row = id ? rows.get(id) : undefined;
            if (!row) continue;
            row.played++;
            if (winner === side) row.wins++;
            else if (winner === null) row.draws++;
            else row.losses++;
          }
        }
        continue;
      }
      const a = rows.get(match.a);
      const b = rows.get(match.b);
      if (!a || !b) continue;
      a.played++;
      b.played++;
      const winner = this.matchWinner(match, tournament.scoring);
      if (winner === 'a') {
        a.wins++;
        b.losses++;
      } else if (winner === 'b') {
        b.wins++;
        a.losses++;
      }
      for (const set of match.sets) {
        if (set.a === null || set.a === undefined || set.b === null || set.b === undefined)
          continue;
        a.points += set.a;
        b.points += set.b;
        a.pointsAgainst += set.b;
        b.pointsAgainst += set.a;
        if (set.a > set.b) {
          a.sets++;
          b.setsAgainst++;
        } else if (set.b > set.a) {
          b.sets++;
          a.setsAgainst++;
        }
      }
    }
    if (tournament.format === 'salad') {
      return [...rows.values()].sort(
        (a, b) => (b.wins * 3 + b.draws) - (a.wins * 3 + a.draws) ||
          a.entry.name.localeCompare(b.entry.name, 'fr'),
      );
    }
    return [...rows.values()].sort(
      (a, b) =>
        b.wins + b.byes - (a.wins + a.byes) ||
        b.sets - b.setsAgainst - (a.sets - a.setsAgainst) ||
        b.points - b.pointsAgainst - (a.points - a.pointsAgainst) ||
        a.entry.name.localeCompare(b.entry.name, 'fr'),
    );
  }
}
