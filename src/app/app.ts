import { Component, effect, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

type TournamentMode = 'simple' | 'double' | 'team';
type CompetitionFormat = 'swiss' | 'pools';
type ScoringMode = 'one-set' | 'sets' | 'time';
type MatchStatus = 'waiting' | 'playing' | 'done';
type Screen = 'matches' | 'participants' | 'ranking';
type CreationStep = 'players' | 'configuration';
type ParticipantTab = 'players' | 'pools';

interface Competitor {
  id: string;
  name: string;
  members: string[];
  pool: number;
}

interface SetScore {
  a: number | null;
  b: number | null;
}

interface Match {
  id: string;
  round: number;
  a: string;
  b: string;
  pool: number;
  eventType?: string;
  status: MatchStatus;
  court?: number;
  sets: SetScore[];
}

interface Tournament {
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
  matches: Match[];
  round: number;
  byeIds: string[];
  status: 'setup' | 'running' | 'finished';
}

interface Standing {
  entry: Competitor;
  played: number;
  wins: number;
  losses: number;
  byes: number;
  sets: number;
  setsAgainst: number;
  points: number;
  pointsAgainst: number;
}

const STORAGE_KEY = 'badachaz.tournament.v1';
const ROSTER_DRAFT_KEY = 'badachaz.roster-draft.v1';
const MIN_POOL_SIZE = 4;
const MAX_POOL_SIZE = 6;

@Component({
  imports: [FormsModule],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {
  readonly tournament = signal<Tournament | null>(null);
  readonly screen = signal<Screen>('matches');
  readonly home = signal(true);
  readonly message = signal('');
  readonly storageWarning = signal(false);
  readonly rosterStorageWarning = signal(false);
  readonly creationStep = signal<CreationStep>('players');
  readonly participantTab = signal<ParticipantTab>('players');
  readonly minPoolSize = MIN_POOL_SIZE;
  readonly maxPoolSize = MAX_POOL_SIZE;

  newName = '';
  newCourts = 4;
  newMode: TournamentMode = 'simple';
  newFormat: CompetitionFormat = 'swiss';
  newScoring: ScoringMode = 'sets';
  newTimedMinutes = 15;
  newPlannedRounds = 0;
  newRoster = '';
  newPlayerName = '';
  newDraw: 'random' | 'manual' = 'random';
  teamSize = 4;
  teamEventsText = 'Simple 1\nSimple 2\nDouble 1\nDouble 2';
  participantName = '';
  assignmentDrafts: Record<string, string> = {};
  groupDraft: string[] = ['', ''];
  entryNameDrafts: Record<string, string> = {};
  readonly poolDragEntryId = signal<string | null>(null);
  readonly poolDragTarget = signal<number | null>(null);
  readonly poolDragPosition = signal({ x: 0, y: 0 });
  poolMoveAnnouncement = '';
  private poolPointer: {
    entryId: string;
    pointerId: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
  } | null = null;
  private poolScrollFrame: number | null = null;

  constructor() {
    this.restoreTournament();
    this.restoreRosterDraft();
    effect(() => {
      const tournament = this.tournament();
      if (!tournament) return;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(tournament));
        this.storageWarning.set(false);
      } catch (error) {
        console.error('Impossible de sauvegarder le tournoi dans le navigateur.', error);
        this.storageWarning.set(true);
      }
    });
  }

  get isSetup(): boolean {
    return this.tournament()?.status === 'setup';
  }

  get currentRoundMatches(): Match[] {
    const tournament = this.tournament();
    if (!tournament) return [];
    return tournament.format === 'swiss'
      ? tournament.matches.filter((match) => match.round === tournament.round)
      : tournament.matches;
  }

  get currentRoundComplete(): boolean {
    const matches = this.currentRoundMatches;
    return matches.length > 0 && matches.every((match) => match.status === 'done');
  }

  get canGenerateNextRound(): boolean {
    const tournament = this.tournament();
    return Boolean(
      tournament &&
      tournament.status === 'running' &&
      tournament.format === 'swiss' &&
      this.currentRoundComplete,
    );
  }

  get activeMatches(): Match[] {
    return this.currentRoundMatches.filter((match) => match.status !== 'done');
  }

  get availableMatch(): Match | undefined {
    return this.currentRoundMatches.find((match) => this.canStart(match));
  }

  get stats(): { done: number; total: number; playing: number } {
    const tournament = this.tournament();
    if (!tournament) return { done: 0, total: 0, playing: 0 };
    return {
      done: tournament.matches.filter((match) => match.status === 'done').length,
      total: tournament.matches.length,
      playing: tournament.matches.filter((match) => match.status === 'playing').length,
    };
  }

  get standingsByPool(): { pool: number; rows: Standing[] }[] {
    const tournament = this.tournament();
    if (!tournament) return [];
    if (tournament.format === 'swiss') {
      return [{ pool: 0, rows: this.calculateStandings(tournament.entries) }];
    }
    return Array.from({ length: tournament.poolCount }, (_, index) => {
      const pool = index + 1;
      const entries = tournament.entries.filter((entry) => entry.pool === pool);
      return { pool, rows: this.calculateStandings(entries) };
    });
  }

  get poolSummaries(): { number: number; count: number; entries: Competitor[] }[] {
    const tournament = this.tournament();
    if (!tournament || tournament.format !== 'pools') return [];
    return Array.from({ length: tournament.poolCount }, (_, index) => {
      const number = index + 1;
      const entries = tournament.entries.filter((entry) => entry.pool === number);
      return {
        number,
        count: entries.length,
        entries,
      };
    });
  }

  get draftEntryCount(): number | null {
    const roster = this.uniqueNames(this.newRoster);
    if (this.newMode === 'simple') return roster.length;
    if (this.newMode === 'double') {
      if (this.newDraw === 'random') {
        return Math.floor(roster.length / 2);
      }
      return null;
    }

    if (this.newDraw === 'random') {
      const teamSize = Math.floor(Number(this.teamSize));
      return teamSize >= 2 && Number.isFinite(teamSize)
        ? Math.floor(roster.length / teamSize)
        : null;
    }
    return null;
  }

  get draftPlayerCount(): number {
    return this.uniqueNames(this.newRoster).length;
  }

  get draftCourtCount(): number {
    return Math.max(1, Math.min(30, Math.floor(Number(this.newCourts)) || 1));
  }

  get suggestedSwissRounds(): number {
    const entries = this.draftEntryCount ?? 0;
    return Math.max(1, Math.ceil(Math.log2(Math.max(2, entries))));
  }

  get draftRoundCount(): number {
    const rounds = Math.floor(Number(this.newPlannedRounds));
    return rounds >= 1 ? Math.min(rounds, 30) : this.suggestedSwissRounds;
  }

  get draftMatchDurationMinutes(): number | null {
    if (this.newScoring === 'one-set') return 8;
    if (this.newScoring === 'sets') return 20;
    const minutes = Math.floor(Number(this.newTimedMinutes));
    return minutes >= 1 && minutes <= 180 ? minutes : null;
  }

  get draftEstimatedMatchCount(): number | null {
    const entryCount = this.draftEntryCount;
    const eventCount = this.newMode === 'team' ? this.uniqueNames(this.teamEventsText).length : 1;
    if (entryCount === null || entryCount < 2 || eventCount < 1) return null;
    if (this.newFormat === 'swiss') {
      return Math.floor(entryCount / 2) * this.draftRoundCount * eventCount;
    }

    const poolCount = Math.ceil(entryCount / MAX_POOL_SIZE);
    if (poolCount > Math.floor(entryCount / MIN_POOL_SIZE)) return null;
    const baseSize = Math.floor(entryCount / poolCount);
    const largerPoolCount = entryCount % poolCount;
    const matches = Array.from({ length: poolCount }, (_, index) => {
      const size = baseSize + (index < largerPoolCount ? 1 : 0);
      return (size * (size - 1)) / 2;
    }).reduce((total, count) => total + count, 0);
    return matches * eventCount;
  }

  get draftEstimatedDurationMinutes(): number | null {
    const matches = this.draftEstimatedMatchCount;
    const duration = this.draftMatchDurationMinutes;
    if (matches === null || duration === null) return null;
    const eventCount = this.newMode === 'team' ? this.uniqueNames(this.teamEventsText).length : 1;
    const waves =
      this.newFormat === 'swiss'
        ? this.estimateSwissWaves(this.draftEntryCount ?? 0, eventCount, this.draftCourtCount) *
          this.draftRoundCount
        : this.estimatePoolWaves(this.draftPoolSizes, eventCount, this.draftCourtCount, matches);
    return waves * duration;
  }

  private get draftPoolSizes(): number[] {
    const entries = this.draftEntryCount;
    if (entries === null || entries < MIN_POOL_SIZE) return [];
    const poolCount = Math.ceil(entries / MAX_POOL_SIZE);
    if (poolCount > Math.floor(entries / MIN_POOL_SIZE)) return [];
    const baseSize = Math.floor(entries / poolCount);
    const largerPoolCount = entries % poolCount;
    return Array.from(
      { length: poolCount },
      (_, index) => baseSize + (index < largerPoolCount ? 1 : 0),
    );
  }

  get tournamentEstimatedMatchCount(): number {
    const tournament = this.tournament();
    if (!tournament) return 0;
    const eventCount = tournament.mode === 'team' ? tournament.teamEvents.length : 1;
    if (tournament.format === 'swiss') {
      return Math.floor(tournament.entries.length / 2) * tournament.plannedRounds * eventCount;
    }
    const matches = this.poolSummaries.reduce(
      (total, pool) => total + (pool.count * (pool.count - 1)) / 2,
      0,
    );
    return matches * eventCount;
  }

  get tournamentEstimatedDurationMinutes(): number {
    const tournament = this.tournament();
    if (!tournament) return 0;
    const eventCount = tournament.mode === 'team' ? tournament.teamEvents.length : 1;
    const waves =
      tournament.format === 'swiss'
        ? this.estimateSwissWaves(tournament.entries.length, eventCount, tournament.courts) *
          tournament.plannedRounds
        : this.estimatePoolWaves(
            this.poolSummaries.map((pool) => pool.count),
            eventCount,
            tournament.courts,
            this.tournamentEstimatedMatchCount,
          );
    return waves * tournament.matchDurationMinutes;
  }

  goToTournamentConfiguration(): void {
    this.message.set('');
    if (this.newPlayerName.trim() && !this.addDraftPlayer()) return;
    if (this.uniqueNames(this.newRoster).length < 2) {
      this.message.set('Ajoutez au moins deux participants pour continuer.');
      return;
    }
    this.creationStep.set('configuration');
  }

  updateDraftRoster(value: string): void {
    this.newRoster = value;
    try {
      localStorage.setItem(ROSTER_DRAFT_KEY, value);
      this.rosterStorageWarning.set(false);
    } catch (error) {
      console.error('Impossible de sauvegarder la liste des joueurs.', error);
      this.rosterStorageWarning.set(true);
    }
  }

  addDraftPlayer(): boolean {
    const name = this.newPlayerName.trim();
    if (!name) {
      this.message.set('Saisissez le nom du joueur à ajouter.');
      return false;
    }
    if (/[\r\n]/.test(name)) {
      this.message.set('Ajoutez un seul joueur à la fois dans ce champ.');
      return false;
    }
    if (
      this.uniqueNames(this.newRoster).some(
        (player) => player.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      this.message.set('Ce joueur est déjà inscrit.');
      return false;
    }
    const roster = this.newRoster.replace(/\s+$/, '');
    this.updateDraftRoster(roster ? `${roster}\n${name}` : name);
    this.newPlayerName = '';
    this.message.set('');
    return true;
  }

  formatDuration(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    if (!hours) return `${minutes} min`;
    return remainingMinutes ? `${hours} h ${remainingMinutes} min` : `${hours} h`;
  }

  createTournament(): void {
    this.message.set('');
    const name = this.newName.trim();
    const roster = this.uniqueNames(this.newRoster);
    const matchDuration = this.draftMatchDurationMinutes;
    if (!name) return this.message.set('Donnez un nom au tournoi.');
    if (roster.length < 2) return this.message.set('Ajoutez au moins deux participants.');
    if (matchDuration === null) {
      return this.message.set('Indiquez une durée de rencontre comprise entre 1 et 180 minutes.');
    }

    let entries: Competitor[] = [];
    let unassignedPlayers: string[] = [];
    if (this.newMode === 'simple') {
      entries = roster.map((player) => this.makeEntry(player, [player], 1));
    } else if (this.newMode === 'double') {
      if (this.newDraw === 'random') {
        const shuffled = this.shuffle(roster);
        const assignedCount = Math.floor(shuffled.length / 2) * 2;
        entries = this.groupPlayers(shuffled.slice(0, assignedCount), 2);
        unassignedPlayers = shuffled.slice(assignedCount);
      }
    } else {
      const events = this.uniqueNames(this.teamEventsText);
      const teamSize = Math.floor(Number(this.teamSize));
      if (!events.length)
        return this.message.set('Ajoutez au moins un type de rencontre par équipe.');
      if (this.newDraw === 'random') {
        if (!Number.isFinite(teamSize) || teamSize < 2) {
          return this.message.set('Indiquez une taille d’équipe valide, d’au moins deux joueurs.');
        }
        const shuffled = this.shuffle(roster);
        const assignedCount = Math.floor(shuffled.length / teamSize) * teamSize;
        entries = this.groupPlayers(shuffled.slice(0, assignedCount), teamSize, 'Équipe');
        unassignedPlayers = shuffled.slice(assignedCount);
      }
    }

    if (this.newMode !== 'simple' && this.newDraw === 'manual') {
      unassignedPlayers = roster;
    }

    const manualGroups = this.newMode !== 'simple' && this.newDraw === 'manual';
    if (!manualGroups && entries.length < 2)
      return this.message.set('Il faut au moins deux paires ou équipes.');
    const poolCount =
      this.newFormat === 'pools' ? Math.max(1, Math.ceil(entries.length / MAX_POOL_SIZE)) : 1;
    if (
      !manualGroups &&
      this.newFormat === 'pools' &&
      poolCount > Math.floor(entries.length / MIN_POOL_SIZE)
    ) {
      return this.message.set(
        `Impossible de répartir ${entries.length} participants en poules de ${MIN_POOL_SIZE} à ${MAX_POOL_SIZE}. Ajustez le nombre de joueurs ou d’équipes.`,
      );
    }
    const preparedEntries =
      this.newFormat === 'pools' ? this.distributeEntries(entries, poolCount) : entries;
    const courts = Math.floor(Number(this.newCourts));
    this.tournament.set({
      id: this.id(),
      name,
      courts: Number.isFinite(courts) ? Math.max(1, Math.min(30, courts)) : 1,
      mode: this.newMode,
      format: this.newFormat,
      scoring: this.newScoring,
      matchDurationMinutes: matchDuration,
      plannedRounds: this.draftRoundCount,
      poolCount,
      teamEvents: this.newMode === 'team' ? this.uniqueNames(this.teamEventsText) : [],
      entries: preparedEntries,
      unassignedPlayers,
      matches: [],
      round: 0,
      byeIds: [],
      status: 'setup',
    });
    this.screen.set('participants');
    this.participantTab.set('players');
    this.participantName = '';
    this.resetCompositionDrafts();
    this.home.set(false);
  }

  startTournament(): void {
    const tournament = this.tournament();
    if (!tournament || tournament.status !== 'setup') return;
    if (this.participantName.trim()) {
      this.participantTab.set('players');
      this.message.set('Ajoutez ou effacez le joueur en cours de saisie avant le lancement.');
      return;
    }
    if (tournament.entries.length < 2) {
      this.participantTab.set('players');
      this.message.set(
        'Il faut au moins deux participants, paires ou équipes pour lancer le tournoi.',
      );
      return;
    }
    if (
      tournament.mode === 'double' &&
      tournament.entries.some((entry) => entry.members.length !== 2)
    ) {
      this.participantTab.set('players');
      this.message.set('Chaque paire doit contenir exactement deux joueurs avant le lancement.');
      return;
    }
    if (
      tournament.mode === 'team' &&
      tournament.entries.some((entry) => entry.members.length === 0)
    ) {
      this.participantTab.set('players');
      this.message.set('Chaque équipe doit contenir au moins un joueur avant le lancement.');
      return;
    }
    if (tournament.format === 'pools') {
      const invalidPool = this.poolSummaries.find(
        (pool) => pool.count < MIN_POOL_SIZE || pool.count > MAX_POOL_SIZE,
      );
      if (invalidPool) {
        this.participantTab.set('pools');
        this.message.set(
          `La poule ${invalidPool.number} compte ${invalidPool.count} participants. Chaque poule doit en avoir de ${MIN_POOL_SIZE} à ${MAX_POOL_SIZE}.`,
        );
        return;
      }
    }
    const matches =
      tournament.format === 'swiss'
        ? this.createSwissRound(tournament, 1)
        : this.createPoolMatches(tournament);
    const latest = this.tournament() ?? tournament;
    this.tournament.set({
      ...latest,
      matches,
      round: 1,
      status: 'running',
    });
    this.message.set('');
    this.screen.set('matches');
  }

  onParticipantTabKeydown(event: KeyboardEvent): void {
    let tab: ParticipantTab;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      tab = this.participantTab() === 'players' ? 'pools' : 'players';
    } else if (event.key === 'Home') {
      tab = 'players';
    } else if (event.key === 'End') {
      tab = 'pools';
    } else {
      return;
    }
    event.preventDefault();
    this.participantTab.set(tab);
    document.getElementById(`participant-tab-${tab}`)?.focus();
  }

  assignPool(entryId: string, value: string): void {
    const tournament = this.tournament();
    const pool = Number(value);
    if (
      !tournament ||
      tournament.status !== 'setup' ||
      tournament.format !== 'pools' ||
      !tournament.entries.some((entry) => entry.id === entryId) ||
      !Number.isInteger(pool) ||
      pool < 1 ||
      pool > tournament.poolCount
    ) {
      return;
    }
    this.updateTournament((tournament) => ({
      ...tournament,
      entries: tournament.entries.map((entry) =>
        entry.id === entryId ? { ...entry, pool } : entry,
      ),
    }));
    this.message.set('');
  }

  movePoolBy(entryId: string, offset: number, event: MouseEvent): void {
    const tournament = this.tournament();
    const entry = tournament?.entries.find((item) => item.id === entryId);
    if (!tournament || tournament.status !== 'setup' || tournament.format !== 'pools' || !entry)
      return;
    const pool = entry.pool + offset;
    if (pool < 1 || pool > tournament.poolCount) return;
    this.assignPool(entryId, String(pool));
    this.poolMoveAnnouncement = `Déplacement de ${entry.name} vers la poule ${pool}.`;
    if (event.detail === 0) {
      requestAnimationFrame(() => {
        const buttons = document.querySelectorAll<HTMLButtonElement>('[data-pool-move]');
        const matching = Array.from(buttons).filter(
          (button) => button.dataset['entryId'] === entryId,
        );
        const next = matching.find((button) => Number(button.dataset['poolMove']) === offset);
        (next ?? matching[0])?.focus();
      });
    }
  }

  startPoolDrag(event: PointerEvent, entryId: string): void {
    const tournament = this.tournament();
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      this.poolPointer !== null ||
      !tournament ||
      tournament.status !== 'setup' ||
      tournament.format !== 'pools' ||
      !tournament.entries.some((entry) => entry.id === entryId)
    ) {
      return;
    }
    event.preventDefault();
    const handle = event.currentTarget;
    if (!(handle instanceof HTMLElement)) return;
    handle.setPointerCapture(event.pointerId);
    this.poolPointer = {
      entryId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
    };
  }

  movePoolDrag(event: PointerEvent): void {
    const pointer = this.poolPointer;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (
      !this.poolDragEntryId() &&
      Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) >= 5
    ) {
      this.poolDragEntryId.set(pointer.entryId);
      this.scrollWhilePoolDragging();
    }
    if (this.poolDragEntryId()) this.updatePoolDragTarget();
  }

  endPoolDrag(event: PointerEvent, cancelled = false): void {
    const pointer = this.poolPointer;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    if (!cancelled && this.poolDragEntryId()) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      this.updatePoolDragTarget();
      const tournament = this.tournament();
      const entry = tournament?.entries.find((item) => item.id === pointer.entryId);
      const pool = this.poolDragTarget();
      if (
        tournament?.status === 'setup' &&
        tournament.format === 'pools' &&
        entry &&
        pool !== null &&
        entry.pool !== pool
      ) {
        this.assignPool(entry.id, String(pool));
        this.poolMoveAnnouncement = `Déplacement de ${entry.name} vers la poule ${pool}.`;
      }
    }
    this.poolPointer = null;
    this.poolDragEntryId.set(null);
    this.poolDragTarget.set(null);
    if (this.poolScrollFrame !== null) cancelAnimationFrame(this.poolScrollFrame);
    this.poolScrollFrame = null;
  }

  private updatePoolDragTarget(): void {
    const pointer = this.poolPointer;
    if (!pointer) return;
    this.poolDragPosition.set({ x: pointer.x, y: pointer.y });
    const card = document
      .elementFromPoint(pointer.x, pointer.y)
      ?.closest<HTMLElement>('[data-pool-number]');
    this.poolDragTarget.set(card ? Number(card.dataset['poolNumber']) : null);
  }

  private scrollWhilePoolDragging(): void {
    const pointer = this.poolPointer;
    if (!pointer || !this.poolDragEntryId()) return;
    const edge = 70;
    const direction = pointer.y < edge ? -1 : pointer.y > window.innerHeight - edge ? 1 : 0;
    if (direction) {
      window.scrollBy(0, direction * 12);
      this.updatePoolDragTarget();
    }
    this.poolScrollFrame = requestAnimationFrame(() => this.scrollWhilePoolDragging());
  }

  updateEntryNameDraft(entryId: string, value: string): void {
    this.entryNameDrafts[entryId] = value;
  }

  saveTeamName(entryId: string): void {
    const tournament = this.tournament();
    const entry = tournament?.entries.find((item) => item.id === entryId);
    if (!tournament || tournament.mode !== 'team' || tournament.status === 'finished' || !entry) {
      return;
    }

    const name = (this.entryNameDrafts[entryId] ?? entry.name).trim();
    if (!name) {
      delete this.entryNameDrafts[entryId];
      this.message.set('Le nom de l’équipe ne peut pas être vide.');
      return;
    }
    if (
      tournament.entries.some(
        (item) => item.id !== entryId && item.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      this.message.set('Une autre équipe porte déjà ce nom.');
      return;
    }

    this.updateTournament((current) => ({
      ...current,
      entries: current.entries.map((item) => (item.id === entryId ? { ...item, name } : item)),
    }));
    delete this.entryNameDrafts[entryId];
    this.message.set('');
  }

  addParticipant(): void {
    const name = this.participantName.trim();
    const tournament = this.tournament();
    if (!tournament || tournament.status !== 'setup') return;
    if (!name || /[\r\n]/.test(name)) {
      this.message.set('Saisissez le nom d’un seul joueur à ajouter.');
      return;
    }
    if (
      [
        ...tournament.entries.flatMap((entry) => entry.members),
        ...tournament.unassignedPlayers,
      ].some((member) => member.toLocaleLowerCase() === name.toLocaleLowerCase())
    ) {
      this.message.set('Ce participant existe déjà.');
      return;
    }
    if (tournament.mode === 'simple') {
      this.updateTournament((current) => ({
        ...current,
        ...this.withPoolDistribution(current, [
          ...current.entries,
          this.makeEntry(name, [name], 1),
        ]),
      }));
    } else {
      this.updateTournament((current) => ({
        ...current,
        unassignedPlayers: [...current.unassignedPlayers, name],
      }));
    }
    this.participantName = '';
    this.message.set('');
  }

  removePlayer(entryId: string, player: string): void {
    const tournament = this.tournament();
    const entry = tournament?.entries.find((item) => item.id === entryId);
    if (!tournament || tournament.status !== 'setup' || !entry || !entry.members.includes(player)) {
      return;
    }
    this.updateTournament((current) => {
      const entries =
        current.mode === 'simple'
          ? current.entries.filter((item) => item.id !== entryId)
          : current.entries.map((item) =>
              item.id === entryId
                ? this.withMembers(
                    current.mode,
                    item,
                    item.members.filter((member) => member !== player),
                  )
                : item,
            );
      return {
        ...current,
        ...this.withPoolDistribution(current, entries),
        unassignedPlayers:
          current.mode === 'simple'
            ? current.unassignedPlayers
            : [...current.unassignedPlayers, player],
      };
    });
    this.message.set('');
  }

  assignPlayer(entryId: string): void {
    const tournament = this.tournament();
    const target = tournament?.entries.find((entry) => entry.id === entryId);
    const player = this.assignmentDrafts[entryId];
    if (!tournament || tournament.status !== 'setup' || tournament.mode === 'simple' || !target) {
      return;
    }
    if (!player || !tournament.unassignedPlayers.includes(player)) {
      this.message.set('Choisissez un joueur disponible.');
      return;
    }
    if (tournament.mode === 'double' && target.members.length >= 2) {
      this.message.set('Cette paire compte déjà deux joueurs.');
      return;
    }
    this.updateTournament((current) => ({
      ...current,
      unassignedPlayers: current.unassignedPlayers.filter((name) => name !== player),
      entries: current.entries.map((entry) =>
        entry.id === target.id
          ? this.withMembers(current.mode, entry, [...entry.members, player])
          : entry,
      ),
    }));
    this.clearPlayerDrafts(player);
    this.message.set('');
  }

  removeUnassignedPlayer(player: string): void {
    const tournament = this.tournament();
    if (
      !tournament ||
      tournament.status !== 'setup' ||
      !tournament.unassignedPlayers.includes(player)
    )
      return;
    this.updateTournament((current) => ({
      ...current,
      unassignedPlayers: current.unassignedPlayers.filter((name) => name !== player),
    }));
    this.clearPlayerDrafts(player);
    this.message.set('');
  }

  availableForGroupSlot(index: number): string[] {
    const players = this.tournament()?.unassignedPlayers ?? [];
    return players.filter(
      (player) =>
        !this.groupDraft.some((selected, other) => other !== index && selected === player),
    );
  }

  addGroupSlot(): void {
    this.groupDraft = [...this.groupDraft, ''];
  }

  removeGroupSlot(index: number): void {
    this.groupDraft = this.groupDraft.filter((_, position) => position !== index);
  }

  setGroupDraftPlayer(index: number, player: string): void {
    this.groupDraft[index] = player;
  }

  createGroup(): void {
    const tournament = this.tournament();
    if (!tournament || tournament.status !== 'setup' || tournament.mode === 'simple') return;
    const members = this.groupDraft.filter(Boolean);
    if (
      (tournament.mode === 'double' && members.length !== 2) ||
      (tournament.mode === 'team' && members.length < 1) ||
      new Set(members).size !== members.length ||
      members.some((member) => !tournament.unassignedPlayers.includes(member))
    ) {
      this.message.set(
        tournament.mode === 'double'
          ? 'Choisissez deux joueurs disponibles différents pour créer la paire.'
          : 'Choisissez au moins un joueur disponible pour créer l’équipe.',
      );
      return;
    }
    let number = 1;
    const prefix = tournament.mode === 'team' ? 'Équipe' : 'Paire';
    while (
      tournament.entries.some(
        (entry) => entry.name.toLocaleLowerCase() === `${prefix} ${number}`.toLocaleLowerCase(),
      )
    ) {
      number++;
    }
    const entry = this.makeEntry(
      tournament.mode === 'double' ? members.join(' / ') : `${prefix} ${number}`,
      members,
      1,
    );
    this.updateTournament((current) => ({
      ...current,
      ...this.withPoolDistribution(current, [...current.entries, entry]),
      unassignedPlayers: current.unassignedPlayers.filter((player) => !members.includes(player)),
    }));
    for (const player of members) this.clearPlayerDrafts(player);
    this.groupDraft = ['', ''];
    this.message.set('');
  }

  removeEmptyGroup(entryId: string): void {
    const tournament = this.tournament();
    const entry = tournament?.entries.find((item) => item.id === entryId);
    if (
      !tournament ||
      tournament.status !== 'setup' ||
      tournament.mode === 'simple' ||
      !entry ||
      entry.members.length > 0
    ) {
      return;
    }
    this.updateTournament((current) => ({
      ...current,
      ...this.withPoolDistribution(
        current,
        current.entries.filter((item) => item.id !== entryId),
      ),
    }));
    delete this.assignmentDrafts[entryId];
    delete this.entryNameDrafts[entryId];
    this.message.set('');
  }

  private clearPlayerDrafts(player: string): void {
    this.groupDraft = this.groupDraft.map((selected) => (selected === player ? '' : selected));
    for (const entryId of Object.keys(this.assignmentDrafts)) {
      if (this.assignmentDrafts[entryId] === player) delete this.assignmentDrafts[entryId];
    }
  }

  private resetCompositionDrafts(): void {
    this.assignmentDrafts = {};
    this.groupDraft = ['', ''];
  }

  redrawDoubles(): void {
    const tournament = this.tournament();
    if (!tournament || tournament.status !== 'setup' || tournament.mode !== 'double') return;
    if (tournament.entries.some((entry) => entry.members.length !== 2)) {
      this.message.set('Complétez chaque paire avant de relancer le tirage.');
      return;
    }
    const players = tournament.entries.flatMap((entry) => entry.members);
    if (players.length % 2 !== 0) {
      this.message.set('Le nombre de joueurs doit rester pair pour reformer les paires.');
      return;
    }
    const shuffled = this.shuffle(players);
    this.updateTournament((current) => ({
      ...current,
      entries: current.entries.map((entry, index) =>
        this.withMembers(current.mode, entry, shuffled.slice(index * 2, index * 2 + 2)),
      ),
    }));
    this.message.set('');
  }

  generateNextRound(): void {
    const tournament = this.tournament();
    if (!tournament || !this.canGenerateNextRound) return;
    const nextRound = tournament.round + 1;
    const matches = this.createSwissRound(tournament, nextRound);
    if (!matches.length) {
      this.message.set('Impossible de former la prochaine ronde.');
      return;
    }
    const latest = this.tournament() ?? tournament;
    this.tournament.set({
      ...latest,
      matches: [...latest.matches, ...matches],
      round: nextRound,
    });
    this.message.set('');
  }

  startNextMatch(): void {
    const match = this.availableMatch;
    if (match) this.startMatch(match.id);
  }

  startMatch(matchId: string): void {
    const tournament = this.tournament();
    const match = tournament?.matches.find((item) => item.id === matchId);
    if (!tournament || !match || !this.canStart(match)) return;
    const busyCourts = new Set(
      tournament.matches.filter((item) => item.status === 'playing').map((item) => item.court),
    );
    const court = Array.from({ length: tournament.courts }, (_, index) => index + 1).find(
      (number) => !busyCourts.has(number),
    );
    if (!court) return this.message.set('Tous les terrains sont occupés.');
    this.updateTournament((current) => ({
      ...current,
      matches: current.matches.map((item) =>
        item.id === matchId ? { ...item, status: 'playing', court } : item,
      ),
    }));
    this.message.set('');
  }

  updateScore(matchId: string, setIndex: number, side: 'a' | 'b', value: string): void {
    const parsed = value === '' ? null : Number(value);
    if (parsed !== null && (!Number.isInteger(parsed) || parsed < 0)) return;
    this.updateTournament((tournament) => ({
      ...tournament,
      matches: tournament.matches.map((match) => {
        if (match.id !== matchId) return match;
        const sets = match.sets.map((set) => ({ ...set }));
        if (!sets[setIndex]) return match;
        sets[setIndex][side] = parsed;
        return { ...match, sets };
      }),
    }));
  }

  updateScoreFromInput(event: Event, matchId: string, setIndex: number, side: 'a' | 'b'): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    this.updateScore(matchId, setIndex, side, event.target.value);
  }

  addSet(matchId: string): void {
    const tournament = this.tournament();
    const match = tournament?.matches.find((item) => item.id === matchId);
    if (!tournament || !match || tournament.scoring !== 'sets' || match.sets.length >= 3) return;
    if (!match.sets.every((set) => this.setWinner(set))) {
      this.message.set('Saisissez un score inégal pour chaque set avant d’en ajouter un autre.');
      return;
    }
    this.updateTournament((current) => ({
      ...current,
      matches: current.matches.map((item) =>
        item.id === matchId ? { ...item, sets: [...item.sets, { a: null, b: null }] } : item,
      ),
    }));
    this.message.set('');
  }

  finishMatch(matchId: string): void {
    const tournament = this.tournament();
    const match = tournament?.matches.find((item) => item.id === matchId);
    if (!tournament || !match || match.status !== 'playing') return;
    if (tournament.scoring === 'time') {
      const score = match.sets[0];
      if (
        score?.a === null ||
        score?.a === undefined ||
        score.b === null ||
        score.b === undefined
      ) {
        return this.message.set('Saisissez le score du set avant de terminer le match.');
      }
      if (score.a === score.b) {
        return this.message.set('En cas d’égalité, attribuez le point décisif avant de terminer.');
      }
    } else if (tournament.scoring === 'one-set') {
      if (!this.setWinner(match.sets[0])) {
        return this.message.set('Saisissez un score inégal pour terminer le match en un set.');
      }
    } else {
      const wins = this.countSetWins(match.sets);
      if (wins.a < 2 && wins.b < 2) {
        return this.message.set(
          'Le match se joue en deux sets gagnants. Ajoutez les sets nécessaires.',
        );
      }
    }
    this.updateTournament((current) => ({
      ...current,
      matches: current.matches.map((item) =>
        item.id === matchId ? { ...item, status: 'done', court: undefined } : item,
      ),
    }));
    this.message.set('');
  }

  awardDecidingPoint(matchId: string, side: 'a' | 'b'): void {
    const tournament = this.tournament();
    const match = tournament?.matches.find((item) => item.id === matchId);
    const score = match?.sets[0];
    if (!tournament || tournament.scoring !== 'time' || !match || match.status !== 'playing')
      return;
    if (
      score?.a === null ||
      score?.a === undefined ||
      score.b === null ||
      score.b === undefined ||
      score.a !== score.b
    ) {
      return this.message.set('Le point décisif est disponible uniquement à égalité.');
    }
    const winnerScore = score[side];
    if (winnerScore === null) return;
    const sets = [{ ...score, [side]: winnerScore + 1 }];
    this.updateTournament((current) => ({
      ...current,
      matches: current.matches.map((item) =>
        item.id === matchId ? { ...item, sets, status: 'done', court: undefined } : item,
      ),
    }));
    this.message.set('');
  }

  finishTournament(): void {
    this.updateTournament((tournament) => ({ ...tournament, status: 'finished' }));
  }

  goHome(): void {
    this.home.set(true);
    if (!this.tournament()) this.creationStep.set('players');
    this.message.set('');
  }

  resumeTournament(): void {
    if (this.tournament()) this.home.set(false);
  }

  beginNewTournament(): void {
    const tournament = this.tournament();
    if (!tournament) {
      this.creationStep.set('players');
      this.message.set('');
      return;
    }
    if (
      !confirm(
        `Supprimer définitivement « ${tournament.name} » et tous ses résultats sur cet appareil ? Exportez-le d’abord si vous souhaitez le conserver.`,
      )
    ) {
      return;
    }
    try {
      localStorage.removeItem(ROSTER_DRAFT_KEY);
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      console.error('Impossible de supprimer la sauvegarde locale.', error);
      this.message.set('Impossible de supprimer le tournoi de cet appareil. Réessayez.');
      return;
    }
    this.tournament.set(null);
    this.participantTab.set('players');
    this.home.set(true);
    this.entryNameDrafts = {};
    this.creationStep.set('players');
    this.newName = '';
    this.newCourts = 4;
    this.newMode = 'simple';
    this.newFormat = 'swiss';
    this.newScoring = 'sets';
    this.newTimedMinutes = 15;
    this.newPlannedRounds = 0;
    this.newRoster = '';
    this.newPlayerName = '';
    this.newDraw = 'random';
    this.teamSize = 4;
    this.teamEventsText = 'Simple 1\nSimple 2\nDouble 1\nDouble 2';
    this.participantName = '';
    this.resetCompositionDrafts();
    this.participantTab.set('players');
    this.screen.set('matches');
    this.message.set('');
    this.storageWarning.set(false);
    this.rosterStorageWarning.set(false);
  }

  exportTournament(): void {
    const tournament = this.tournament();
    if (!tournament) return;
    const blob = new Blob([JSON.stringify(tournament, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${this.slug(tournament.name)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async importTournament(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const imported = this.validateTournament(JSON.parse(await file.text()) as unknown);
      this.entryNameDrafts = {};
      this.participantName = '';
      this.resetCompositionDrafts();
      this.tournament.set(imported);
      this.screen.set(imported.status === 'setup' ? 'participants' : 'matches');
      this.home.set(false);
      this.message.set('');
    } catch (error) {
      console.error('Import du tournoi impossible.', error);
      this.message.set('Ce fichier ne contient pas un tournoi valide.');
    } finally {
      input.value = '';
    }
  }

  getEntry(id: string): Competitor | undefined {
    return this.tournament()?.entries.find((entry) => entry.id === id);
  }

  matchWinner(match: Match): 'a' | 'b' | null {
    const tournament = this.tournament();
    if (!tournament) return null;
    if (tournament.scoring === 'time') {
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
    if (tournament.scoring === 'one-set') return this.setWinner(match.sets[0]);
    const wins = this.countSetWins(match.sets);
    return wins.a >= 2 ? 'a' : wins.b >= 2 ? 'b' : null;
  }

  canShowDecidingPoint(match: Match): boolean {
    const score = match.sets[0];
    return Boolean(
      this.tournament()?.scoring === 'time' &&
      match.status === 'playing' &&
      score?.a !== null &&
      score?.a !== undefined &&
      score.b !== null &&
      score.b !== undefined &&
      score.a === score.b,
    );
  }

  private canStart(match: Match): boolean {
    const tournament = this.tournament();
    if (!tournament || tournament.status !== 'running' || match.status !== 'waiting') return false;
    const playing = tournament.matches.filter((item) => item.status === 'playing');
    if (playing.length >= tournament.courts) return false;
    const busyEntries = new Set(playing.flatMap((item) => [item.a, item.b]));
    return !busyEntries.has(match.a) && !busyEntries.has(match.b);
  }

  private createSwissRound(tournament: Tournament, round: number): Match[] {
    let ordered = [...tournament.entries];
    if (round === 1) {
      ordered = this.shuffle(ordered);
    } else {
      const standings = this.calculateStandings(ordered);
      const order = new Map(standings.map((standing, index) => [standing.entry.id, index]));
      ordered.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    }

    const byeIds = [...tournament.byeIds];
    if (ordered.length % 2 === 1) {
      let byeIndex = -1;
      for (let index = ordered.length - 1; index >= 0; index--) {
        if (!byeIds.includes(ordered[index].id)) {
          byeIndex = index;
          break;
        }
      }
      if (byeIndex < 0) byeIndex = ordered.length - 1;
      const [bye] = ordered.splice(byeIndex, 1);
      byeIds.push(bye.id);
    }
    const pairs = this.pairSwiss(ordered, this.priorMeetingKeys(tournament.matches));
    const matches = this.expandPairs(tournament, pairs, round);
    this.tournament.update((current) => (current ? { ...current, byeIds } : current));
    return matches;
  }

  private createPoolMatches(tournament: Tournament): Match[] {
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

  private withPoolDistribution(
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

  private distributeEntries(entries: Competitor[], poolCount: number): Competitor[] {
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

  private expandPairs(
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

  private pairSwiss(
    entries: Competitor[],
    played: Set<string>,
  ): { a: Competitor; b: Competitor }[] {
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

  private calculateStandings(entries: Competitor[]): Standing[] {
    const tournament = this.tournament();
    if (!tournament) return [];
    const rows = new Map(
      entries.map((entry) => [
        entry.id,
        {
          entry,
          played: 0,
          wins: 0,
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
      const a = rows.get(match.a);
      const b = rows.get(match.b);
      if (!a || !b) continue;
      a.played++;
      b.played++;
      const winner = this.matchWinner(match);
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
    return [...rows.values()].sort(
      (a, b) =>
        b.wins + b.byes - (a.wins + a.byes) ||
        b.sets - b.setsAgainst - (a.sets - a.setsAgainst) ||
        b.points - b.pointsAgainst - (a.points - a.pointsAgainst) ||
        a.entry.name.localeCompare(b.entry.name, 'fr'),
    );
  }

  private priorMeetingKeys(matches: Match[]): Set<string> {
    return new Set(matches.map((match) => this.meetingKey(match.a, match.b)));
  }

  private meetingKey(a: string, b: string): string {
    return [a, b].sort().join(':');
  }

  private countSetWins(sets: SetScore[]): { a: number; b: number } {
    return sets.reduce<{ a: number; b: number }>(
      (wins, set) => {
        const winner = this.setWinner(set);
        if (winner) wins[winner]++;
        return wins;
      },
      { a: 0, b: 0 },
    );
  }

  private estimateSwissWaves(entries: number, eventCount: number, courts: number): number {
    if (entries < 2) return 0;
    const matchesPerRound = Math.floor(entries / 2) * eventCount;
    return Math.max(Math.ceil(matchesPerRound / courts), eventCount);
  }

  private estimatePoolWaves(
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

  private setWinner(set: SetScore): 'a' | 'b' | null {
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

  private groupPlayers(players: string[], size: number, prefix = ''): Competitor[] {
    const groups: Competitor[] = [];
    for (let index = 0; index < players.length; index += size) {
      const members = players.slice(index, index + size);
      const name = prefix ? `${prefix} ${groups.length + 1}` : members.join(' / ');
      groups.push(this.makeEntry(name, members, 1));
    }
    return groups;
  }

  private makeEntry(name: string, members: string[], pool: number): Competitor {
    return { id: this.id(), name, members, pool };
  }

  private withMembers(mode: TournamentMode, entry: Competitor, members: string[]): Competitor {
    return {
      ...entry,
      members,
      name: mode === 'double' ? members.join(' / ') || 'Paire vide' : entry.name,
    };
  }

  private uniqueNames(text: string): string[] {
    const names = text
      .split(/\r?\n/)
      .map((name) => name.trim())
      .filter(Boolean);
    return [...new Map(names.map((name) => [name.toLocaleLowerCase(), name])).values()];
  }

  private shuffle<T>(items: T[]): T[] {
    const shuffled = [...items];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const swap = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
    }
    return shuffled;
  }

  private updateTournament(updater: (tournament: Tournament) => Tournament): void {
    this.tournament.update((current) => (current ? updater(current) : current));
  }

  private restoreTournament(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const tournament = this.validateTournament(JSON.parse(raw) as unknown);
        this.tournament.set(tournament);
        this.screen.set(tournament.status === 'setup' ? 'participants' : 'matches');
      }
    } catch (error) {
      console.error('Impossible de restaurer le tournoi local.', error);
      this.message.set(
        'La sauvegarde locale est illisible. Vous pouvez importer une sauvegarde JSON.',
      );
    }
  }

  private restoreRosterDraft(): void {
    try {
      this.newRoster = localStorage.getItem(ROSTER_DRAFT_KEY) ?? '';
    } catch (error) {
      console.error('Impossible de restaurer la liste des joueurs.', error);
      this.rosterStorageWarning.set(true);
    }
  }

  private validateTournament(value: unknown): Tournament {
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

  private id(): string {
    return (
      globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
  }

  private slug(value: string): string {
    return (
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'tournoi'
    );
  }
}
