import { Service, inject, signal } from '@angular/core';
import {
  CompetitionFormat,
  Competitor,
  CreationStep,
  MAX_POOL_SIZE,
  MIN_POOL_SIZE,
  PLAYER_LEVELS,
  PlayerLevel,
  PlayerLevelAssignment,
  ScoringMode,
  TournamentMode,
} from './tournament.model';
import { TournamentRepository } from './tournament.repository';
import { TournamentRules } from './tournament.rules';
import { TournamentStore } from './tournament.store';
import { parsePairCsv, parsePlayerCsv, PlayerImport } from './player-csv';

interface DraftGroup {
  name: string;
  members: string[];
}

@Service()
export class TournamentCreationService {
  private readonly store = inject(TournamentStore);
  private readonly rules = inject(TournamentRules);
  private readonly repository = inject(TournamentRepository);
  readonly message = this.store.message;
  readonly rosterStorageWarning = this.store.rosterStorageWarning;
  readonly minPoolSize = MIN_POOL_SIZE;
  readonly maxPoolSize = MAX_POOL_SIZE;

  readonly creationStep = signal<CreationStep>('details');
  readonly nameError = signal('');
  newName = '';
  newCourts = 4;
  newMode: TournamentMode = 'simple';
  newFormat: CompetitionFormat = 'swiss';
  newScoring: ScoringMode = 'sets';
  newTimedMinutes = 15;
  newPlannedRounds: number | null = null;
  private editingPlannedRounds = false;
  newRoster = '';
  newPlayerName = '';
  newPlayerLevel: PlayerLevel | null = null;
  newPlayerGroup = '';
  newGroupLevel: PlayerLevel | null = null;
  readonly rosterNotice = signal('');
  readonly importingPlayers = signal(false);
  private draftLevels: PlayerLevelAssignment[] = [];
  newDraw: 'random' | 'manual' = 'random';
  teamSize = 4;
  teamEventsText = 'Simple 1\nSimple 2\nDouble 1\nDouble 2';
  draftGroups: DraftGroup[] = [];
  groupName = '';
  groupPlayers = ['', ''];

  constructor() {
    this.restoreRosterDraft();
  }

  goHome(): void {
    if (!this.store.tournament()) this.creationStep.set('details');
    this.store.goHome();
  }

  private resetForm(): void {
    this.creationStep.set('details');
    this.nameError.set('');
    this.newName = '';
    this.newCourts = 4;
    this.newMode = 'simple';
    this.newFormat = 'swiss';
    this.newScoring = 'sets';
    this.newTimedMinutes = 15;
    this.newPlannedRounds = null;
    this.editingPlannedRounds = false;
    this.draftLevels = [];
    this.updateDraftRoster('');
    this.newPlayerName = '';
    this.newPlayerLevel = null;
    this.newPlayerGroup = '';
    this.newGroupLevel = null;
    this.rosterNotice.set('');
    this.newDraw = 'random';
    this.teamSize = 4;
    this.teamEventsText = 'Simple 1\nSimple 2\nDouble 1\nDouble 2';
    this.draftGroups = [];
    this.groupName = '';
    this.groupPlayers = ['', ''];
  }

  formatDuration(minutes: number): string {
    return this.store.formatDuration(minutes);
  }

  get draftEntryCount(): number | null {
    const roster = this.rules.uniqueNames(this.newRoster);
    if (this.newFormat === 'salad') return roster.length;
    if (this.newMode === 'simple') return roster.length;
    if (this.newMode === 'double') {
      if (this.newDraw === 'random') {
        return Math.floor(roster.length / 2);
      }
      return this.draftGroups.length || null;
    }

    if (this.newDraw === 'random') {
      const teamSize = Math.floor(Number(this.teamSize));
      return teamSize >= 2 && Number.isFinite(teamSize)
        ? Math.floor(roster.length / teamSize)
        : null;
    }
    return this.draftGroups.length || null;
  }

  get draftPlayerCount(): number {
    return this.draftPlayers.length;
  }

  get draftPlayers(): string[] {
    return this.rules.uniqueNames(this.newRoster);
  }

  draftPlayerLevel(name: string): PlayerLevel | null {
    return this.rules.playerLevel(this.draftLevels, name);
  }

  get draftPlayerRows(): { name: string; level: PlayerLevel | null }[] {
    return this.draftPlayers.map((name) => ({ name, level: this.draftPlayerLevel(name) }));
  }

  setDraftPlayerLevel(name: string, level: PlayerLevel | null): void {
    this.setDraftPlayerLevels([name], level);
  }

  setDraftPlayerLevels(names: string[], level: PlayerLevel | null): void {
    const players = new Set(this.draftPlayers);
    if (
      !names.length ||
      names.some((name) => !players.has(name)) ||
      (level !== null && !PLAYER_LEVELS.includes(level))
    ) {
      this.message.set('Niveau de joueur invalide.');
      return;
    }
    this.draftLevels = names.reduce(
      (levels, name) => this.rules.withPlayerLevel(levels, name, level),
      this.draftLevels,
    );
    this.saveRosterDraft();
    this.message.set('');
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

  get plannedRoundsInput(): number | null {
    return this.editingPlannedRounds ? this.newPlannedRounds : this.draftRoundCount;
  }

  updatePlannedRounds(value: number | null): void {
    this.editingPlannedRounds = true;
    this.newPlannedRounds = value;
  }

  finishEditingPlannedRounds(): void {
    this.editingPlannedRounds = false;
  }

  get draftMatchDurationMinutes(): number | null {
    if (this.newFormat !== 'salad' && this.newScoring === 'one-set') return 8;
    if (this.newFormat !== 'salad' && this.newScoring === 'sets') return 20;
    const minutes = Math.floor(Number(this.newTimedMinutes));
    return minutes >= 1 && minutes <= 180 ? minutes : null;
  }

  get draftEstimatedMatchCount(): number | null {
    const entryCount = this.draftEntryCount;
    const eventCount =
      this.newFormat !== 'salad' && this.newMode === 'team' ? this.rules.uniqueNames(this.teamEventsText).length : 1;
    if (entryCount === null || entryCount < (this.newFormat === 'salad' ? 4 : 2) || eventCount < 1) return null;
    if (this.newFormat === 'salad') return Math.floor(entryCount / 4) * this.draftRoundCount;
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
    const eventCount =
      this.newFormat !== 'salad' && this.newMode === 'team' ? this.rules.uniqueNames(this.teamEventsText).length : 1;
    const waves =
      this.newFormat === 'salad'
        ? Math.ceil(Math.floor((this.draftEntryCount ?? 0) / 4) / this.draftCourtCount) * this.draftRoundCount
        : this.newFormat === 'swiss'
        ? this.rules.estimateSwissWaves(
            this.draftEntryCount ?? 0,
            eventCount,
            this.draftCourtCount,
          ) * this.draftRoundCount
        : this.rules.estimatePoolWaves(
            this.draftPoolSizes,
            eventCount,
            this.draftCourtCount,
            matches,
          );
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

  goToPlayers(): void {
    this.message.set('');
    if (!this.newName.trim()) {
      this.nameError.set('Donnez un nom au tournoi.');
      return;
    }
    this.nameError.set('');
    this.creationStep.set('players');
  }

  goToTournamentConfiguration(): void {
    this.message.set('');
    if (this.importingPlayers()) {
      this.message.set('Attendez la fin de l’import des joueurs.');
      return;
    }
    if (this.newPlayerName.trim() && !this.addDraftPlayer()) return;
    if (this.newPlayerGroup.trim()) this.addDraftGroup();
    if (this.rules.uniqueNames(this.newRoster).length < 2) {
      this.message.set('Ajoutez au moins deux participants pour continuer.');
      return;
    }
    if (this.newFormat === 'salad' && this.draftPlayerCount < 4) {
      this.message.set('Ajoutez au moins quatre joueurs pour un tournoi salade.');
      return;
    }
    if (this.newFormat !== 'salad' && this.newMode !== 'simple' && this.newDraw === 'manual') {
      if ((this.newMode === 'team' && this.groupName.trim()) || this.groupPlayers.some(Boolean)) {
        this.message.set('Ajoutez ou effacez la paire ou l’équipe en cours de saisie.');
        return;
      }
      if (this.draftGroups.length < 2) {
        this.message.set('Constituez au moins deux paires ou équipes pour continuer.');
        return;
      }
      if (
        this.draftGroups.some((group) =>
          this.newMode === 'double' ? group.members.length !== 2 : group.members.length < 1,
        )
      ) {
        this.message.set('Vérifiez la composition des paires ou équipes avant de continuer.');
        return;
      }
    }
    this.editingPlannedRounds = false;
    this.creationStep.set('configuration');
  }

  availableGroupPlayers(index: number): string[] {
    const assigned = new Set(this.draftGroups.flatMap((group) => group.members));
    return this.draftPlayers.filter(
      (player) =>
        !assigned.has(player) &&
        !this.groupPlayers.some((selected, position) => position !== index && selected === player),
    );
  }

  addGroupPlayerSlot(): void {
    this.groupPlayers = [...this.groupPlayers, ''];
  }

  removeGroupPlayerSlot(index: number): void {
    this.groupPlayers = this.groupPlayers.filter((_, position) => position !== index);
  }

  addDraftTeam(): void {
    const members = this.groupPlayers.filter(Boolean);
    const available = new Set(this.draftPlayers);
    const assigned = new Set(this.draftGroups.flatMap((group) => group.members));
    if (
      this.newMode === 'simple' ||
      (this.newMode === 'double' ? members.length !== 2 : members.length < 1) ||
      new Set(members).size !== members.length ||
      members.some((player) => !available.has(player) || assigned.has(player))
    ) {
      this.message.set(
        this.newMode === 'double'
          ? 'Choisissez deux joueurs disponibles différents pour créer la paire.'
          : 'Choisissez au moins un joueur disponible pour créer l’équipe.',
      );
      return;
    }
    let number = 1;
    while (this.draftGroups.some((group) => group.name.toLocaleLowerCase() === `équipe ${number}`)) {
      number++;
    }
    const name = this.newMode === 'double' ? members.join(' / ') : this.groupName.trim() || `Équipe ${number}`;
    if (this.draftGroups.some((group) => group.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      this.message.set('Ce nom de paire ou d’équipe existe déjà.');
      return;
    }
    this.draftGroups = [...this.draftGroups, { name, members }];
    this.groupName = '';
    this.groupPlayers = ['', ''];
    this.message.set('');
  }

  removeDraftTeam(index: number): void {
    this.draftGroups = this.draftGroups.filter((_, position) => position !== index);
    this.message.set('');
  }

  async importDraftPairs(file: File): Promise<void> {
    if (this.importingPlayers()) return;
    if (this.groupPlayers.some(Boolean)) {
      this.message.set('Ajoutez ou effacez la paire en cours de saisie avant l’import.');
      return;
    }
    this.importingPlayers.set(true);
    this.rosterNotice.set('');
    this.message.set('');
    let text: string;
    try {
      text = await file.text();
    } catch (error) {
      console.error('Impossible de lire le fichier CSV des paires.', error);
      this.message.set('Impossible de lire le fichier CSV. Aucune paire ajoutée.');
      this.importingPlayers.set(false);
      return;
    }
    const result = parsePairCsv(text);
    if (result.error) {
      this.message.set(result.error);
    } else if (this.newFormat === 'salad' || this.newMode !== 'double' || this.newDraw !== 'manual') {
      this.message.set('L’import de paires est réservé aux doubles avec paires existantes.');
    } else {
      const groups = new Set(this.draftGroups.map((group) => group.name.toLocaleLowerCase()));
      const assigned = new Set(
        this.draftGroups.flatMap((group) => group.members.map((name) => name.toLocaleLowerCase())),
      );
      if (result.pairs.some((pair) =>
        groups.has(pair.name.toLocaleLowerCase()) ||
        pair.players.some((player) => assigned.has(player.name.toLocaleLowerCase())),
      )) {
        this.message.set('Une paire ou un joueur figure déjà dans les paires constituées. Aucune paire ajoutée.');
      } else {
        this.mergeDraftPlayers(result.pairs.flatMap((pair) => pair.players));
        const players = new Map(this.draftPlayers.map((name) => [name.toLocaleLowerCase(), name]));
        this.draftGroups = [
          ...this.draftGroups,
          ...result.pairs.map((pair) => ({
            name: pair.name,
            members: pair.players.map((player) => players.get(player.name.toLocaleLowerCase())!),
          })),
        ];
        this.rosterNotice.set(`${result.pairs.length} paire${result.pairs.length === 1 ? '' : 's'} importée${result.pairs.length === 1 ? '' : 's'}.`);
      }
    }
    this.importingPlayers.set(false);
  }

  updateDraftRoster(value: string): void {
    this.newRoster = value;
    this.saveRosterDraft();
  }

  private saveRosterDraft(): void {
    try {
      this.repository.saveRoster(this.newRoster);
      this.repository.saveRosterLevels(this.draftLevels);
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
    this.mergeDraftPlayers([{ name, level: this.newPlayerLevel }]);
    this.newPlayerName = '';
    this.message.set('');
    return true;
  }

  addDraftGroup(): void {
    const names = this.newPlayerGroup
      .split(/\r\n|\r|\n/)
      .map((name) => name.trim())
      .filter(Boolean);
    if (!names.length) {
      this.message.set('Saisissez au moins un joueur à ajouter.');
      return;
    }
    this.mergeDraftPlayers(names.map((name) => ({ name, level: this.newGroupLevel })));
    this.newPlayerGroup = '';
    this.message.set('');
  }

  async importDraftPlayers(file: File): Promise<void> {
    if (this.importingPlayers()) return;
    this.importingPlayers.set(true);
    this.rosterNotice.set('');
    this.message.set('');
    let text: string;
    try {
      text = await file.text();
    } catch (error) {
      console.error('Impossible de lire le fichier CSV.', error);
      this.message.set('Impossible de lire le fichier CSV. Aucun joueur ajouté.');
      this.importingPlayers.set(false);
      return;
    }
    const result = parsePlayerCsv(text);
    if (result.error) this.message.set(result.error);
    else this.mergeDraftPlayers(result.players);
    this.importingPlayers.set(false);
  }

  removeDraftPlayer(name: string): void {
    this.removeDraftPlayers([name]);
  }

  removeDraftPlayers(names: string[]): void {
    const selected = new Set(names);
    const affectedGroups = this.draftGroups.filter((group) =>
      group.members.some((name) => selected.has(name)),
    );
    if (affectedGroups.length && this.newFormat !== 'salad' && this.newMode !== 'simple' && this.newDraw === 'manual') {
      this.message.set('Retirez d’abord la paire ou l’équipe contenant ces joueurs.');
      return;
    }
    if (affectedGroups.length) {
      this.draftGroups = this.draftGroups.filter((group) =>
        !group.members.some((name) => selected.has(name)),
      );
    }
    const players = this.draftPlayers;
    for (const name of players) {
      if (selected.has(name)) {
        this.draftLevels = this.rules.withPlayerLevel(this.draftLevels, name, null);
      }
    }
    this.updateDraftRoster(players.filter((player) => !selected.has(player)).join('\n'));
    this.groupPlayers = this.groupPlayers.map((player) => selected.has(player) ? '' : player);
    this.rosterNotice.set(
      affectedGroups.length
        ? 'Les paires ou équipes contenant ces joueurs ont été retirées de la préparation.'
        : '',
    );
    this.message.set('');
  }

  private mergeDraftPlayers(players: PlayerImport[]): void {
    const roster = this.draftPlayers;
    const known = new Set(roster.map((name) => name.toLocaleLowerCase()));
    let duplicates = 0;
    for (const player of players) {
      const key = player.name.toLocaleLowerCase();
      if (known.has(key)) {
        duplicates++;
        continue;
      }
      known.add(key);
      roster.push(player.name);
      this.draftLevels = this.rules.withPlayerLevel(this.draftLevels, player.name, player.level);
    }
    this.updateDraftRoster(roster.join('\n'));
    const added = players.length - duplicates;
    this.rosterNotice.set(
      `${added} joueur${added === 1 ? '' : 's'} ajouté${added === 1 ? '' : 's'}.` +
        (duplicates
          ? ` ${duplicates} doublon${duplicates === 1 ? '' : 's'} ignoré${duplicates === 1 ? '' : 's'}.`
          : ''),
    );
  }

  createTournament(): void {
    this.message.set('');
    const name = this.newName.trim();
    const roster = this.rules.uniqueNames(this.newRoster);
    const playerLevels = this.draftLevels.filter((assignment) =>
      roster.some(
        (player) => player.toLocaleLowerCase() === assignment.name.trim().toLocaleLowerCase(),
      ),
    );
    const matchDuration = this.draftMatchDurationMinutes;
    if (!name) return this.message.set('Donnez un nom au tournoi.');
    if (this.newFormat === 'salad' && roster.length < 4)
      return this.message.set('Ajoutez au moins quatre joueurs pour un tournoi salade.');
    if (roster.length < 2) return this.message.set('Ajoutez au moins deux participants.');
    if (matchDuration === null) {
      return this.message.set('Indiquez une durée de rencontre comprise entre 1 et 180 minutes.');
    }

    let entries: Competitor[] = [];
    let unassignedPlayers: string[] = [];
    if (this.newFormat === 'salad' || this.newMode === 'simple') {
      entries = roster.map((player) => this.rules.makeEntry(player, [player], 1));
    } else if (this.newMode === 'double') {
      if (this.newDraw === 'random') {
        const shuffled = this.rules.shuffle(roster);
        const assignedCount = Math.floor(shuffled.length / 2) * 2;
        entries = this.rules.groupPlayers(
          this.rules.balancedPlayers(shuffled.slice(0, assignedCount), 2, playerLevels),
          2,
        );
        unassignedPlayers = shuffled.slice(assignedCount);
      }
    } else {
      const events = this.rules.uniqueNames(this.teamEventsText);
      const teamSize = Math.floor(Number(this.teamSize));
      if (!events.length)
        return this.message.set('Ajoutez au moins un type de rencontre par équipe.');
      if (this.newDraw === 'random') {
        if (!Number.isFinite(teamSize) || teamSize < 2) {
          return this.message.set('Indiquez une taille d’équipe valide, d’au moins deux joueurs.');
        }
        const shuffled = this.rules.shuffle(roster);
        const assignedCount = Math.floor(shuffled.length / teamSize) * teamSize;
        entries = this.rules.groupPlayers(
          this.rules.balancedPlayers(shuffled.slice(0, assignedCount), teamSize, playerLevels),
          teamSize,
          'Équipe',
        );
        unassignedPlayers = shuffled.slice(assignedCount);
      }
    }

    if (this.newFormat !== 'salad' && this.newMode !== 'simple' && this.newDraw === 'manual') {
      entries = this.draftGroups.map((group) => this.rules.makeEntry(group.name, [...group.members], 1));
      const assigned = new Set(this.draftGroups.flatMap((group) => group.members));
      unassignedPlayers = roster.filter((player) => !assigned.has(player));
    }

    const manualGroups = this.newFormat !== 'salad' && this.newMode !== 'simple' && this.newDraw === 'manual';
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
      this.newFormat === 'pools' ? this.rules.distributeEntries(entries, poolCount) : entries;
    const courts = Math.floor(Number(this.newCourts));
    const created = this.store.prepareTournament({
      id: this.rules.id(),
      name,
      courts: Number.isFinite(courts) ? Math.max(1, Math.min(30, courts)) : 1,
      mode: this.newFormat === 'salad' ? 'double' : this.newMode,
      format: this.newFormat,
      scoring: this.newFormat === 'salad' ? 'time' : this.newScoring,
      matchDurationMinutes: matchDuration,
      plannedRounds: this.draftRoundCount,
      poolCount,
      teamEvents: this.newFormat !== 'salad' && this.newMode === 'team' ? this.rules.uniqueNames(this.teamEventsText) : [],
      entries: preparedEntries,
      unassignedPlayers,
      playerLevels,
      matches: [],
      round: 0,
      byeIds: [],
      status: 'setup',
    });
    if (created) this.resetForm();
  }

  private restoreRosterDraft(): void {
    try {
      this.newRoster = this.repository.loadRoster();
      this.draftLevels = this.repository.loadRosterLevels();
    } catch (error) {
      console.error('Impossible de restaurer la liste des joueurs.', error);
      this.rosterStorageWarning.set(true);
    }
  }
}
