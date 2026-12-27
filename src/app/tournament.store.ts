import { Service, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  CompetitionFormat,
  Competitor,
  CreationStep,
  Match,
  MAX_POOL_SIZE,
  MIN_POOL_SIZE,
  PLAYER_LEVELS,
  ParticipantTab,
  PlayerLevel,
  ScoringMode,
  SetScore,
  Standing,
  Tournament,
  TournamentMode,
} from './tournament.model';
import { ConcurrentTournamentUpdateError, TournamentRepository } from './tournament.repository';
import { TournamentRules } from './tournament.rules';

@Service()
export class TournamentStore {
  private readonly router = inject(Router);
  private readonly repository = inject(TournamentRepository);
  private readonly rules = inject(TournamentRules);
  readonly tournament = signal<Tournament | null>(null);
  private readonly savedTournaments = signal<Tournament[]>([]);
  readonly tournaments = computed(() => {
    const tournaments = this.savedTournaments();
    const current = this.tournament();
    if (!current) return tournaments;
    const index = tournaments.findIndex((tournament) => tournament.id === current.id);
    if (index < 0) return [...tournaments, current];
    return tournaments.map((tournament) => (tournament.id === current.id ? current : tournament));
  });
  private readonly lastTournamentUrls = new Map<string, string>();
  private storageReadable = true;
  readonly message = signal('');
  readonly storageWarning = signal(false);
  readonly rosterStorageWarning = signal(false);

  readonly participantTab = signal<ParticipantTab>('players');
  readonly minPoolSize = MIN_POOL_SIZE;
  readonly maxPoolSize = MAX_POOL_SIZE;

  private readonly orderedActiveMatches = computed(() => {
    const tournament = this.tournament();
    if (!tournament) return [];
    const currentMatches =
      tournament.format !== 'pools'
        ? tournament.matches.filter((match) => match.round === tournament.round)
        : tournament.matches;
    const playing = tournament.matches.filter((match) => match.status === 'playing');
    const ordered = currentMatches.filter((match) => match.status === 'playing');
    let remaining = currentMatches.filter((match) => match.status === 'waiting');
    let busyEntries = new Set(playing.flatMap((match) => this.matchParticipants(match)));
    let occupiedCourts = playing.length;

    while (remaining.length) {
      const next: Match[] = [];
      for (const match of remaining) {
        if (
          occupiedCourts < tournament.courts &&
          this.matchParticipants(match).every((id) => !busyEntries.has(id))
        ) {
          ordered.push(match);
          occupiedCourts++;
          for (const id of this.matchParticipants(match)) busyEntries.add(id);
        } else {
          next.push(match);
        }
      }
      remaining = next;
      busyEntries = new Set();
      occupiedCourts = 0;
    }
    return ordered;
  });

  participantName = '';
  assignmentDrafts: Record<string, string> = {};
  groupDraft: string[] = ['', ''];
  entryNameDrafts: Record<string, string> = {};

  constructor() {
    this.restoreTournament();
    effect(() => {
      const tournaments = this.tournaments();
      const activeId = this.tournament()?.id ?? null;
      if (!this.storageReadable) return;
      try {
        this.repository.save({ tournaments, activeId });
        this.storageWarning.set(false);
      } catch (error) {
        console.error('Impossible de sauvegarder le tournoi dans le navigateur.', error);
        this.storageWarning.set(true);
        if (error instanceof ConcurrentTournamentUpdateError) {
          this.message.set(
            'Les tournois ont changé dans un autre onglet. Exportez vos modifications non sauvegardées, puis rechargez cette page.',
          );
        }
      }
    });
  }

  get isSetup(): boolean {
    return this.tournament()?.status === 'setup';
  }

  get currentRoundMatches(): Match[] {
    const tournament = this.tournament();
    if (!tournament) return [];
    return tournament.format !== 'pools'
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
      tournament.format !== 'pools' &&
      this.currentRoundComplete,
    );
  }

  get activeMatches(): Match[] {
    return this.orderedActiveMatches();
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

  completedMatchCount(tournament: Tournament): number {
    return tournament.matches.filter((match) => match.status === 'done').length;
  }

  get standingsByPool(): { pool: number; rows: Standing[] }[] {
    const tournament = this.tournament();
    if (!tournament) return [];
    if (tournament.format !== 'pools') {
      return [{ pool: 0, rows: this.rules.calculateStandings(tournament, tournament.entries) }];
    }
    return Array.from({ length: tournament.poolCount }, (_, index) => {
      const pool = index + 1;
      const entries = tournament.entries.filter((entry) => entry.pool === pool);
      return { pool, rows: this.rules.calculateStandings(tournament, entries) };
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

  get tournamentEstimatedMatchCount(): number {
    const tournament = this.tournament();
    if (!tournament) return 0;
    const eventCount = tournament.mode === 'team' ? tournament.teamEvents.length : 1;
    if (tournament.format === 'salad') {
      return Math.floor(tournament.entries.length / 4) * tournament.plannedRounds;
    }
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
      tournament.format === 'salad'
        ? Math.ceil(Math.floor(tournament.entries.length / 4) / tournament.courts) * tournament.plannedRounds
        : tournament.format === 'swiss'
        ? this.rules.estimateSwissWaves(tournament.entries.length, eventCount, tournament.courts) *
          tournament.plannedRounds
        : this.rules.estimatePoolWaves(
            this.poolSummaries.map((pool) => pool.count),
            eventCount,
            tournament.courts,
            this.tournamentEstimatedMatchCount,
          );
    return waves * tournament.matchDurationMinutes;
  }

  formatDuration(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    if (!hours) return `${minutes} min`;
    return remainingMinutes ? `${hours} h ${remainingMinutes} min` : `${hours} h`;
  }

  prepareTournament(tournament: Tournament): boolean {
    const tournaments = this.tournaments();
    if (!this.persistCollection([...tournaments, tournament], tournament.id)) return false;
    this.savedTournaments.set([...tournaments, tournament]);
    this.selectTournament(tournament);
    this.lastTournamentUrls.set(tournament.id, '/tournoi/participants');
    void this.router.navigateByUrl('/tournoi/participants');
    return true;
  }

  private selectTournament(tournament: Tournament): void {
    this.tournament.set(tournament);
    this.participantTab.set('players');
    this.participantName = '';
    this.entryNameDrafts = {};
    this.resetCompositionDrafts();
  }

  startTournament(): void {
    const tournament = this.tournament();
    if (!tournament || tournament.status !== 'setup') return;
    if (this.participantName.trim()) {
      this.participantTab.set('players');
      this.message.set('Ajoutez ou effacez le joueur en cours de saisie avant le lancement.');
      return;
    }
    if (tournament.format === 'salad' && tournament.entries.length < 4) {
      this.participantTab.set('players');
      this.message.set('Il faut au moins quatre joueurs pour lancer un tournoi salade.');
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
      tournament.format !== 'salad' && tournament.mode === 'double' &&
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
      tournament.format === 'salad'
        ? this.createSaladRound(tournament, 1)
        : tournament.format === 'swiss'
        ? this.createSwissRound(tournament, 1)
        : this.rules.createPoolMatches(tournament);
    const latest = this.tournament() ?? tournament;
    this.tournament.set({
      ...latest,
      matches,
      round: 1,
      status: 'running',
    });
    this.message.set('');
    this.lastTournamentUrls.set(tournament.id, '/tournoi/rencontres');
    void this.router.navigateByUrl('/tournoi/rencontres');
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
    if (tournament.mode === 'simple' || tournament.format === 'salad') {
      this.updateTournament((current) => ({
        ...current,
        ...this.rules.withPoolDistribution(current, [
          ...current.entries,
          this.rules.makeEntry(name, [name], 1),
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

  playerLevel(name: string): PlayerLevel | null {
    return this.rules.playerLevel(this.tournament()?.playerLevels ?? [], name);
  }

  get levelPlayerRows(): { name: string; level: PlayerLevel | null }[] {
    const tournament = this.tournament();
    if (!tournament) return [];
    const players = [
      ...tournament.entries.flatMap((entry) => entry.members),
      ...tournament.unassignedPlayers,
    ];
    const unique = new Map(players.map((name) => [name.trim().toLocaleLowerCase(), name]));
    return [...unique.values()].map((name) => ({ name, level: this.playerLevel(name) }));
  }

  setPlayerLevel(name: string, level: PlayerLevel | null): void {
    this.setPlayerLevels([name], level);
  }

  setPlayerLevels(names: string[], level: PlayerLevel | null): void {
    const tournament = this.tournament();
    if (!tournament || tournament.status !== 'setup') return;
    const players = new Set(this.levelPlayerRows.map((player) => player.name));
    if (
      !names.length ||
      names.some((name) => !players.has(name)) ||
      (level !== null && !PLAYER_LEVELS.includes(level))
    ) {
      this.message.set('Niveau de joueur invalide.');
      return;
    }
    this.updateTournament((current) => ({
      ...current,
      playerLevels: names.reduce(
        (levels, name) => this.rules.withPlayerLevel(levels, name, level),
        current.playerLevels ?? [],
      ),
    }));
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
        current.mode === 'simple' || current.format === 'salad'
          ? current.entries.filter((item) => item.id !== entryId)
          : current.entries.map((item) =>
              item.id === entryId
                ? this.rules.withMembers(
                    current.mode,
                    item,
                    item.members.filter((member) => member !== player),
                  )
                : item,
            );
      return {
        ...current,
        playerLevels:
          current.mode === 'simple' || current.format === 'salad'
            ? this.rules.withPlayerLevel(current.playerLevels ?? [], player, null)
            : current.playerLevels,
        ...this.rules.withPoolDistribution(current, entries),
        unassignedPlayers:
          current.mode === 'simple' || current.format === 'salad'
            ? current.unassignedPlayers
            : [...current.unassignedPlayers, player],
      };
    });
    this.message.set('');
  }

  removeParticipant(player: string): void {
    this.removeParticipants([player]);
  }

  removeParticipants(players: string[]): void {
    const tournament = this.tournament();
    if (!tournament || tournament.status !== 'setup') return;
    const availablePlayers = new Set(this.levelPlayerRows.map((row) => row.name));
    const selected = new Set(players.filter((player) => availablePlayers.has(player)));
    if (!selected.size) return;

    this.updateTournament((current) => {
      const entries =
        current.mode === 'simple' || current.format === 'salad'
          ? current.entries.filter((entry) => !entry.members.some((member) => selected.has(member)))
          : current.entries.map((entry) =>
              this.rules.withMembers(
                current.mode,
                entry,
                entry.members.filter((member) => !selected.has(member)),
              ),
            );
      return {
        ...current,
        ...this.rules.withPoolDistribution(current, entries),
        unassignedPlayers: current.unassignedPlayers.filter((name) => !selected.has(name)),
        playerLevels: [...selected].reduce(
          (levels, name) => this.rules.withPlayerLevel(levels, name, null),
          current.playerLevels ?? [],
        ),
      };
    });
    for (const name of selected) this.clearPlayerDrafts(name);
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
          ? this.rules.withMembers(current.mode, entry, [...entry.members, player])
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
      playerLevels: this.rules.withPlayerLevel(current.playerLevels ?? [], player, null),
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
    const entry = this.rules.makeEntry(
      tournament.mode === 'double' ? members.join(' / ') : `${prefix} ${number}`,
      members,
      1,
    );
    this.updateTournament((current) => ({
      ...current,
      ...this.rules.withPoolDistribution(current, [...current.entries, entry]),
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
      ...this.rules.withPoolDistribution(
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
    if (!tournament || tournament.status !== 'setup' || tournament.mode !== 'double' || tournament.format === 'salad') return;
    if (tournament.entries.some((entry) => entry.members.length !== 2)) {
      this.message.set('Complétez chaque paire avant de relancer le tirage.');
      return;
    }
    const players = tournament.entries.flatMap((entry) => entry.members);
    if (players.length % 2 !== 0) {
      this.message.set('Le nombre de joueurs doit rester pair pour reformer les paires.');
      return;
    }
    const shuffled = this.rules.balancedPlayers(players, 2, tournament.playerLevels ?? []);
    this.updateTournament((current) => ({
      ...current,
      entries: current.entries.map((entry, index) =>
        this.rules.withMembers(current.mode, entry, shuffled.slice(index * 2, index * 2 + 2)),
      ),
    }));
    this.message.set('');
  }

  generateNextRound(): void {
    const tournament = this.tournament();
    if (!tournament || !this.canGenerateNextRound) return;
    const nextRound = tournament.round + 1;
    const matches = tournament.format === 'salad'
      ? this.createSaladRound(tournament, nextRound)
      : this.createSwissRound(tournament, nextRound);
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
    if (!(event.target instanceof HTMLElement) || event.target.localName !== 'wa-input') return;
    this.updateScore(matchId, setIndex, side, (event.target as HTMLElement & { value: string }).value);
  }

  addSet(matchId: string): void {
    const tournament = this.tournament();
    const match = tournament?.matches.find((item) => item.id === matchId);
    if (!tournament || !match || tournament.scoring !== 'sets' || match.sets.length >= 3) return;
    if (!match.sets.every((set) => this.rules.setWinner(set))) {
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
      if (score.a === score.b && tournament.format !== 'salad') {
        return this.message.set('En cas d’égalité, attribuez le point décisif avant de terminer.');
      }
    } else if (tournament.scoring === 'one-set') {
      if (!this.rules.setWinner(match.sets[0])) {
        return this.message.set('Saisissez un score inégal pour terminer le match en un set.');
      }
    } else {
      const wins = this.rules.countSetWins(match.sets);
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
    if (!tournament || tournament.scoring !== 'time' || tournament.format === 'salad' || !match || match.status !== 'playing')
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
    const tournament = this.tournament();
    if (tournament && this.router.url.startsWith('/tournoi/')) {
      this.lastTournamentUrls.set(tournament.id, this.router.url);
    }
    this.message.set('');
    void this.router.navigateByUrl('/');
  }

  resumeTournament(id = this.tournament()?.id): void {
    const tournaments = this.tournaments();
    const tournament = tournaments.find((item) => item.id === id);
    if (!tournament) return;
    this.savedTournaments.set(tournaments);
    this.selectTournament(tournament);
    this.message.set('');
    const url =
      this.lastTournamentUrls.get(tournament.id) ||
      (tournament.status === 'setup' ? '/tournoi/participants' : '/tournoi/rencontres');
    void this.router.navigateByUrl(url);
  }

  deleteTournament(id: string): void {
    const tournaments = this.tournaments();
    if (!tournaments.some((item) => item.id === id)) return;
    const remaining = tournaments.filter((item) => item.id !== id);
    const active = this.tournament()?.id === id ? null : this.tournament();
    if (!this.persistCollection(remaining, active?.id ?? null)) {
      return;
    }
    this.savedTournaments.set(remaining);
    this.tournament.set(active);
    this.lastTournamentUrls.delete(id);
    this.message.set('');
    this.storageWarning.set(false);
  }

  exportTournament(id: string): void {
    const tournament = this.tournaments().find((item) => item.id === id);
    if (!tournament) {
      this.message.set('Ce tournoi ne peut pas être exporté car il est introuvable.');
      return;
    }
    const blob = new Blob([JSON.stringify(tournament, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${this.rules.slug(tournament.name)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async importTournament(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const imported = this.repository.validate(JSON.parse(await file.text()) as unknown);
      const tournaments = this.tournaments();
      if (
        tournaments.some((tournament) => tournament.id === imported.id) &&
        !confirm(`Remplacer le tournoi existant « ${imported.name} » par cette sauvegarde ?`)
      )
        return;
      const updated = [
        ...tournaments.filter((tournament) => tournament.id !== imported.id),
        imported,
      ];
      if (!this.persistCollection(updated, imported.id)) return;
      this.savedTournaments.set(updated);
      this.selectTournament(imported);
      const url = imported.status === 'setup' ? '/tournoi/participants' : '/tournoi/rencontres';
      this.lastTournamentUrls.set(imported.id, url);
      void this.router.navigateByUrl(url);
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

  matchSideName(match: Match, side: 'a' | 'b'): string {
    const id = match[side];
    const partner = side === 'a' ? match.partnerA : match.partnerB;
    return [this.getEntry(id)?.name, partner ? this.getEntry(partner)?.name : undefined]
      .filter(Boolean).join(' / ');
  }

  get restingPlayers(): Competitor[] {
    const tournament = this.tournament();
    if (!tournament || tournament.format !== 'salad' || tournament.round < 1) return [];
    const playing = new Set(this.currentRoundMatches.flatMap((match) =>
      [match.a, match.b, match.partnerA, match.partnerB]));
    return tournament.entries.filter((entry) => !playing.has(entry.id));
  }

  matchWinner(match: Match): 'a' | 'b' | null {
    const tournament = this.tournament();
    return tournament ? this.rules.matchWinner(match, tournament.scoring) : null;
  }

  canShowDecidingPoint(match: Match): boolean {
    const score = match.sets[0];
    return Boolean(
      this.tournament()?.scoring === 'time' && this.tournament()?.format !== 'salad' &&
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
    const busyEntries = new Set(playing.flatMap((item) => this.matchParticipants(item)));
    return this.matchParticipants(match).every((id) => !busyEntries.has(id));
  }

  private matchParticipants(match: Match): string[] {
    return [match.a, match.b, match.partnerA, match.partnerB].filter(
      (id): id is string => id !== undefined,
    );
  }

  private createSwissRound(tournament: Tournament, round: number): Match[] {
    let ordered = [...tournament.entries];
    if (round === 1) {
      ordered = this.rules.shuffle(ordered);
    } else {
      const standings = this.rules.calculateStandings(tournament, ordered);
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
    const pairs = this.rules.pairSwiss(ordered, this.rules.priorMeetingKeys(tournament.matches));
    const matches = this.rules.expandPairs(tournament, pairs, round);
    this.tournament.update((current) => (current ? { ...current, byeIds } : current));
    return matches;
  }

  private createSaladRound(tournament: Tournament, round: number): Match[] {
    const { matches, rested } = this.rules.createSaladRound(tournament, round);
    this.tournament.update((current) => current
      ? { ...current, byeIds: [...current.byeIds, ...rested] }
      : current);
    return matches;
  }

  private updateTournament(updater: (tournament: Tournament) => Tournament): void {
    this.tournament.update((current) => (current ? updater(current) : current));
  }

  private restoreTournament(): void {
    try {
      const { tournaments, activeId } = this.repository.load();
      this.savedTournaments.set(tournaments);
      this.tournament.set(tournaments.find((tournament) => tournament.id === activeId) ?? null);
    } catch (error) {
      this.storageReadable = false;
      console.error('Impossible de restaurer le tournoi local.', error);
      this.message.set(
        'La sauvegarde locale est illisible et ne sera pas remplacée. Conservez les données de ce navigateur et réessayez.',
      );
    }
  }

  private persistCollection(tournaments: Tournament[], activeId: string | null): boolean {
    if (!this.storageReadable) {
      this.message.set('La sauvegarde locale est illisible ; elle ne sera pas remplacée.');
      return false;
    }
    try {
      this.repository.save({ tournaments, activeId });
      this.storageWarning.set(false);
      return true;
    } catch (error) {
      console.error('Impossible de sauvegarder les tournois dans le navigateur.', error);
      this.storageWarning.set(true);
      this.message.set(
        error instanceof ConcurrentTournamentUpdateError
          ? 'Les tournois ont changé dans un autre onglet. Exportez vos modifications non sauvegardées, puis rechargez cette page.'
          : 'Impossible de sauvegarder les tournois sur cet appareil.',
      );
      return false;
    }
  }
}
