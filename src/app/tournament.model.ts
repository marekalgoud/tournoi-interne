export type TournamentMode = 'simple' | 'double' | 'team';
export type CompetitionFormat = 'swiss' | 'pools' | 'salad';
export type ScoringMode = 'one-set' | 'sets' | 'time';
export type MatchStatus = 'waiting' | 'playing' | 'done';
export type CreationStep = 'details' | 'players' | 'configuration';
export type ParticipantTab = 'players' | 'pools';
export type PlayerLevel = 1 | 2 | 3 | 4 | 5;

export const PLAYER_LEVELS: readonly PlayerLevel[] = [1, 2, 3, 4, 5];

export interface PlayerLevelAssignment {
  name: string;
  level: PlayerLevel;
}

export const MIN_POOL_SIZE = 4;
export const MAX_POOL_SIZE = 6;

export interface Competitor {
  id: string;
  name: string;
  members: string[];
  pool: number;
}

export interface SetScore {
  a: number | null;
  b: number | null;
}

export interface Match {
  id: string;
  round: number;
  a: string;
  b: string;
  partnerA?: string;
  partnerB?: string;
  pool: number;
  eventType?: string;
  status: MatchStatus;
  court?: number;
  sets: SetScore[];
}

export interface Tournament {
  id: string;
  name: string;
  courts: number;
  mode: TournamentMode;
  format: CompetitionFormat;
  scoring: ScoringMode;
  matchDurationMinutes: number;
  plannedRounds: number;
  poolCount: number;
  teamEvents: string[];
  entries: Competitor[];
  unassignedPlayers: string[];
  playerLevels?: PlayerLevelAssignment[];
  matches: Match[];
  round: number;
  byeIds: string[];
  status: 'setup' | 'running' | 'finished';
}

export interface Standing {
  entry: Competitor;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  byes: number;
  sets: number;
  setsAgainst: number;
  points: number;
  pointsAgainst: number;
}
