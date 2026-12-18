import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    localStorage.removeItem('badachaz.tournament.v1');
    localStorage.removeItem('badachaz.roster-draft.v1');
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  it('creates a tournament and generates the first Swiss round', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Tournoi du club';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha';

    app.createTournament();
    expect(app.tournament()?.entries).toHaveLength(4);
    app.startTournament();

    expect(app.tournament()?.status).toBe('running');
    expect(app.tournament()?.matches).toHaveLength(2);
  });

  it('returns home without losing a tournament and restores it after reload', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.newName = 'Tournoi du club';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    app.createTournament();
    app.startTournament();
    const matchId = app.tournament()!.matches[0].id;
    app.startMatch(matchId);
    app.updateScore(matchId, 0, 'a', '12');
    app.screen.set('ranking');
    fixture.detectChanges();

    fixture.nativeElement.querySelector('.brand').click();
    fixture.detectChanges();
    expect(app.home()).toBe(true);
    expect(fixture.nativeElement.querySelector('.home-tournament-card').textContent).toContain(
      'Tournoi du club',
    );
    expect(app.tournament()!.matches[0].sets[0].a).toBe(12);

    fixture.nativeElement.querySelector('.home-tournament-card button').click();
    fixture.detectChanges();
    expect(app.home()).toBe(false);
    expect(app.screen()).toBe('ranking');

    const restored = TestBed.createComponent(App).componentInstance;
    expect(restored.home()).toBe(true);
    expect(restored.tournament()?.name).toBe('Tournoi du club');
    expect(restored.tournament()?.matches[0].sets[0].a).toBe(12);
  });

  it('preserves the player draft when returning home during creation', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.updateDraftRoster('Alice\nCamille');
    app.goToTournamentConfiguration();
    app.goHome();
    expect(app.creationStep()).toBe('players');
    expect(app.newRoster).toBe('Alice\nCamille');
  });

  it('only deletes the current tournament after confirmation on the home page', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.newName = 'Tournoi en cours';
    app.newRoster = 'Alice\nCamille';
    app.createTournament();
    app.startTournament();
    app.goHome();
    fixture.detectChanges();

    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false);
    try {
      fixture.nativeElement.querySelector('.delete-tournament-button').click();
      expect(app.tournament()?.name).toBe('Tournoi en cours');
      expect(localStorage.getItem('badachaz.tournament.v1')).not.toBeNull();

      confirmation.mockReturnValue(true);
      fixture.nativeElement.querySelector('.delete-tournament-button').click();
      fixture.detectChanges();
      expect(app.tournament()).toBeNull();
      expect(localStorage.getItem('badachaz.tournament.v1')).toBeNull();
      expect(fixture.nativeElement.querySelector('textarea[name="roster"]')).not.toBeNull();
      expect(TestBed.createComponent(App).componentInstance.tournament()).toBeNull();
    } finally {
      confirmation.mockRestore();
    }
  });

  it('keeps the tournament accessible if its stored data cannot be deleted', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Tournoi';
    app.newRoster = 'Alice\nCamille';
    app.createTournament();
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((key) => {
      if (key === 'badachaz.tournament.v1') throw new Error('Stockage indisponible');
    });
    try {
      app.beginNewTournament();
      expect(app.tournament()?.name).toBe('Tournoi');
      expect(app.message()).toContain('Impossible de supprimer');
    } finally {
      confirmation.mockRestore();
      removeItem.mockRestore();
    }
  });

  it('requires a decisive point for a tied timed set', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Tournoi chrono';
    app.newScoring = 'time';
    app.newRoster = 'Alice\nCamille';
    app.createTournament();
    app.startTournament();

    const match = app.tournament()!.matches[0];
    app.startMatch(match.id);
    app.updateScore(match.id, 0, 'a', '18');
    app.updateScore(match.id, 0, 'b', '18');
    expect(app.matchWinner(app.tournament()!.matches[0])).toBeNull();

    app.awardDecidingPoint(match.id, 'b');
    expect(app.tournament()!.matches[0].status).toBe('done');
    expect(app.matchWinner(app.tournament()!.matches[0])).toBe('b');
  });

  it('estimates pool duration from match count, court count, and scoring format', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newFormat = 'pools';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    app.newCourts = 3;
    app.newScoring = 'one-set';

    expect(app.draftEstimatedMatchCount).toBe(12);
    expect(app.draftMatchDurationMinutes).toBe(8);
    expect(app.draftEstimatedDurationMinutes).toBe(32);

    app.newScoring = 'sets';
    expect(app.draftEstimatedDurationMinutes).toBe(80);

    app.newScoring = 'time';
    app.newTimedMinutes = 10;
    expect(app.draftEstimatedDurationMinutes).toBe(40);

    app.newCourts = 20;
    app.newScoring = 'one-set';
    expect(app.draftEstimatedDurationMinutes).toBe(24);
  });

  it('estimates Swiss duration using the planned round count', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie\nAlex\nSam';
    app.newCourts = 4;
    app.newPlannedRounds = 3;

    expect(app.draftEstimatedMatchCount).toBe(15);
    expect(app.draftEstimatedDurationMinutes).toBe(120);

    app.createTournament();
    expect(app.tournamentEstimatedDurationMinutes).toBe(120);
  });

  it('finishes a one-set match from a decisive set score', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newScoring = 'one-set';
    app.newRoster = 'Alice\nCamille';
    app.createTournament();
    app.startTournament();

    const match = app.tournament()!.matches[0];
    app.startMatch(match.id);
    app.updateScore(match.id, 0, 'a', '18');
    app.updateScore(match.id, 0, 'b', '18');
    expect(app.matchWinner(app.tournament()!.matches[0])).toBeNull();
    app.finishMatch(match.id);
    expect(app.tournament()!.matches[0].status).toBe('playing');

    app.updateScore(match.id, 0, 'a', '21');
    app.updateScore(match.id, 0, 'b', '18');
    expect(app.matchWinner(app.tournament()!.matches[0])).toBe('a');

    app.finishMatch(match.id);
    expect(app.tournament()!.matches[0].status).toBe('done');
  });

  it('requires the participant step before configuring a tournament', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newRoster = 'Alice';
    app.goToTournamentConfiguration();
    expect(app.creationStep()).toBe('players');
    expect(app.message()).toContain('au moins deux participants');

    app.newRoster = 'Alice\nCamille';
    app.goToTournamentConfiguration();
    expect(app.creationStep()).toBe('configuration');
  });

  it('adds players individually and preserves the editable list on reload', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.updateDraftRoster('Alice\nCamille');
    app.newPlayerName = '  Morgan  ';
    expect(app.addDraftPlayer()).toBe(true);
    expect(app.newRoster).toBe('Alice\nCamille\nMorgan');
    expect(app.newPlayerName).toBe('');

    app.newPlayerName = 'ALICE';
    expect(app.addDraftPlayer()).toBe(false);
    expect(app.message()).toContain('déjà inscrit');
    expect(app.newRoster).toBe('Alice\nCamille\nMorgan');

    const restored = TestBed.createComponent(App).componentInstance;
    expect(restored.newRoster).toBe('Alice\nCamille\nMorgan');
    restored.updateDraftRoster('Alice\nMorgan');
    expect(localStorage.getItem('badachaz.roster-draft.v1')).toBe('Alice\nMorgan');
  });

  it('includes a pending individual player when moving to configuration', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newPlayerName = 'Alice';
    app.addDraftPlayer();
    app.newPlayerName = 'Camille';
    app.goToTournamentConfiguration();

    expect(app.creationStep()).toBe('configuration');
    expect(app.newRoster).toBe('Alice\nCamille');
    expect(app.newPlayerName).toBe('');
  });

  it('forms doubles from the registered players', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Tournoi en double';
    app.newMode = 'double';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    app.createTournament();

    const entries = app.tournament()!.entries;
    expect(entries).toHaveLength(2);
    expect(entries.every((entry) => entry.members.length === 2)).toBe(true);
    expect(entries.flatMap((entry) => entry.members).sort()).toEqual([
      'Alice',
      'Camille',
      'Morgan',
      'Sacha',
    ]);
  });

  it('adds and removes singles before launch, including an empty saved setup', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.newName = 'Simple';
    app.newRoster = 'Alice\nCamille';
    app.createTournament();
    for (const entry of [...app.tournament()!.entries]) {
      app.removePlayer(entry.id, entry.members[0]);
    }
    app.startTournament();
    expect(app.tournament()?.status).toBe('setup');
    expect(app.message()).toContain('au moins deux');
    fixture.detectChanges();

    const restored = TestBed.createComponent(App).componentInstance;
    expect(restored.tournament()?.entries).toHaveLength(0);
    restored.participantName = 'Morgan';
    restored.addParticipant();
    restored.participantName = 'Sacha';
    restored.addParticipant();
    restored.startTournament();
    expect(restored.tournament()?.status).toBe('running');
    const entry = restored.tournament()!.entries[0];
    restored.removePlayer(entry.id, entry.members[0]);
    expect(restored.tournament()?.entries).toHaveLength(2);
  });

  it('moves players through the available list and blocks incomplete pairs', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Double';
    app.newMode = 'double';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    app.createTournament();
    const [first, second] = app.tournament()!.entries;
    const firstPlayer = first.members[0];
    const secondPlayer = second.members[0];

    app.removePlayer(first.id, firstPlayer);
    expect(app.tournament()!.unassignedPlayers).toContain(firstPlayer);
    app.startTournament();
    expect(app.tournament()?.status).toBe('setup');
    expect(app.message()).toContain('exactement deux');
    app.removePlayer(second.id, secondPlayer);
    app.assignmentDrafts[first.id] = secondPlayer;
    app.assignPlayer(first.id);
    app.assignmentDrafts[second.id] = firstPlayer;
    app.assignPlayer(second.id);
    expect(app.getEntry(first.id)?.members).toContain(secondPlayer);
    expect(app.getEntry(second.id)?.members).toContain(firstPlayer);
    app.startTournament();
    expect(app.tournament()?.status).toBe('running');
  });

  it('keeps pool assignments when redrawing doubles', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Doubles en poules';
    app.newMode = 'double';
    app.newFormat = 'pools';
    app.newRoster = Array.from({ length: 16 }, (_, index) => `Joueur ${index + 1}`).join('\n');
    app.createTournament();
    const entries = app.tournament()!.entries;
    app.assignPool(entries[0].id, '2');
    app.assignPool(entries[4].id, '1');
    const poolsById = app.tournament()!.entries.map(({ id, pool }) => ({ id, pool }));

    app.redrawDoubles();
    expect(app.tournament()!.entries.map(({ id, pool }) => ({ id, pool }))).toEqual(poolsById);
    expect(app.tournament()!.entries.every((entry) => entry.members.length === 2)).toBe(true);
  });

  it('keeps empty teams until filled or explicitly removed', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.newName = 'Équipes';
    app.newMode = 'team';
    app.teamSize = 2;
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    app.createTournament();
    const [first, second] = app.tournament()!.entries;
    for (const member of first.members) {
      app.removePlayer(first.id, member);
      app.assignmentDrafts[second.id] = member;
      app.assignPlayer(second.id);
    }
    expect(app.getEntry(first.id)?.members).toEqual([]);
    app.startTournament();
    expect(app.message()).toContain('au moins un joueur');
    fixture.detectChanges();
    expect(TestBed.createComponent(App).componentInstance.getEntry(first.id)?.members).toEqual([]);

    app.participantName = 'Lou';
    app.addParticipant();
    app.assignmentDrafts[first.id] = 'Lou';
    app.assignPlayer(first.id);
    expect(app.getEntry(first.id)?.members).toEqual(['Lou']);
    app.participantName = 'Alex';
    app.addParticipant();
    app.groupDraft = ['Alex', ''];
    app.createGroup();
    const newGroup = app.tournament()!.entries[2].id;
    app.removePlayer(newGroup, 'Alex');
    expect(app.getEntry(newGroup)?.members).toEqual([]);
    app.removeEmptyGroup(newGroup);
    expect(app.getEntry(newGroup)).toBeUndefined();
    app.startTournament();
    expect(app.tournament()?.status).toBe('running');
  });

  it('creates pairs manually from available players and retains reserves after launch and reload', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.newName = 'Double manuel';
    app.newMode = 'double';
    app.newDraw = 'manual';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha\nLou';
    app.createTournament();
    expect(app.tournament()!.entries).toHaveLength(0);
    expect(app.tournament()!.unassignedPlayers).toHaveLength(5);

    app.groupDraft = ['Alice', 'Alice'];
    app.createGroup();
    expect(app.tournament()!.entries).toHaveLength(0);
    expect(app.message()).toContain('différents');
    app.groupDraft = ['Alice', 'Camille'];
    expect(app.availableForGroupSlot(1)).not.toContain('Alice');
    app.createGroup();
    app.groupDraft = ['Morgan', 'Sacha'];
    app.createGroup();
    expect(app.tournament()!.unassignedPlayers).toEqual(['Lou']);
    app.participantName = 'LOU';
    app.addParticipant();
    expect(app.message()).toContain('existe déjà');
    app.participantName = '';
    app.startTournament();
    expect(app.tournament()!.status).toBe('running');
    expect(app.tournament()!.matches).toHaveLength(1);
    fixture.detectChanges();

    const restored = TestBed.createComponent(App).componentInstance;
    expect(restored.tournament()!.unassignedPlayers).toEqual(['Lou']);
    expect(restored.tournament()!.status).toBe('running');
  });

  it('keeps an odd player available after a random draw and allows their removal', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Double';
    app.newMode = 'double';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha\nLou';
    app.createTournament();
    expect(app.tournament()!.entries).toHaveLength(2);
    expect(app.tournament()!.unassignedPlayers).toHaveLength(1);
    const reserve = app.tournament()!.unassignedPlayers[0];
    app.removeUnassignedPlayer(reserve);
    expect(app.tournament()!.unassignedPlayers).toEqual([]);
    expect(app.tournament()!.entries.flatMap((entry) => entry.members)).not.toContain(reserve);
  });

  it('creates manual teams in pools and redistributes them when the pool count changes', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Équipes en poules';
    app.newMode = 'team';
    app.newDraw = 'manual';
    app.newFormat = 'pools';
    app.newRoster = Array.from({ length: 8 }, (_, index) => `Joueur ${index + 1}`).join('\n');
    app.createTournament();

    for (let index = 1; index <= 8; index++) {
      app.groupDraft = [`Joueur ${index}`, ''];
      app.createGroup();
    }
    expect(app.poolSummaries.map((pool) => pool.count)).toEqual([4, 4]);
    app.startTournament();
    expect(app.tournament()!.status).toBe('running');
  });

  it('keeps players left over by a random team draw as reserves', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Équipes';
    app.newMode = 'team';
    app.teamSize = 2;
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha\nLou';
    app.createTournament();
    expect(app.tournament()!.entries).toHaveLength(2);
    expect(app.tournament()!.unassignedPlayers).toHaveLength(1);
    app.startTournament();
    expect(app.tournament()!.status).toBe('running');
  });

  it('restores legacy saves and rejects duplicate available players', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Double';
    app.newMode = 'double';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    app.createTournament();
    const saved = JSON.parse(JSON.stringify(app.tournament()));
    delete saved.unassignedPlayers;
    localStorage.setItem('badachaz.tournament.v1', JSON.stringify(saved));
    expect(TestBed.createComponent(App).componentInstance.tournament()!.unassignedPlayers).toEqual(
      [],
    );

    saved.unassignedPlayers = [saved.entries[0].members[0]];
    localStorage.setItem('badachaz.tournament.v1', JSON.stringify(saved));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const invalid = TestBed.createComponent(App).componentInstance;
      expect(invalid.tournament()).toBeNull();
      expect(invalid.message()).toContain('illisible');
    } finally {
      consoleError.mockRestore();
    }
  });

  it('preserves manual pool assignments when the number of pools does not change', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Poules';
    app.newFormat = 'pools';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    app.createTournament();
    const entries = app.tournament()!.entries;
    app.assignPool(entries[0].id, '2');
    app.assignPool(entries[4].id, '1');
    app.removePlayer(entries[1].id, entries[1].members[0]);
    expect(app.getEntry(entries[0].id)?.pool).toBe(2);
    expect(app.getEntry(entries[4].id)?.pool).toBe(1);
    app.startTournament();
    expect(app.message()).toContain('de 4 à 6');
  });

  it('moves pool entrants with accessible buttons and preserves launch validation', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.newName = 'Poules';
    app.newFormat = 'pools';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    app.createTournament();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('#participant-tab-pools').click();
    fixture.detectChanges();

    const entry = app.tournament()!.entries[0];
    const move = fixture.nativeElement.querySelector(
      `[data-entry-id="${entry.id}"][data-pool-move="1"]`,
    ) as HTMLButtonElement;
    move.click();
    fixture.detectChanges();
    expect(app.getEntry(entry.id)?.pool).toBe(2);
    expect(app.poolSummaries.map((pool) => pool.count)).toEqual([3, 5]);
    expect(app.poolMoveAnnouncement).toContain('poule 2');
    app.participantTab.set('players');
    app.startTournament();
    expect(app.tournament()!.status).toBe('setup');
    expect(app.message()).toContain('de 4 à 6');
    expect(app.participantTab()).toBe('pools');
    fixture.detectChanges();

    const moveBack = fixture.nativeElement.querySelector(
      `[data-entry-id="${entry.id}"][data-pool-move="-1"]`,
    ) as HTMLButtonElement;
    moveBack.click();
    fixture.detectChanges();
    expect(app.poolSummaries.map((pool) => pool.count)).toEqual([4, 4]);
    expect(TestBed.createComponent(App).componentInstance.getEntry(entry.id)?.pool).toBe(1);
    app.startTournament();
    expect(app.tournament()!.status).toBe('running');
  });

  it('switches between participant and pool tabs without losing composition or input', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.newName = 'Doubles en poules';
    app.newMode = 'double';
    app.newFormat = 'pools';
    app.newRoster = Array.from({ length: 8 }, (_, index) => `Joueur ${index + 1}`).join('\n');
    app.createTournament();
    fixture.detectChanges();

    const playersTab = fixture.nativeElement.querySelector(
      '#participant-tab-players',
    ) as HTMLElement;
    const poolsTab = fixture.nativeElement.querySelector('#participant-tab-pools') as HTMLElement;
    const playersPanel = fixture.nativeElement.querySelector(
      '#participant-panel-players',
    ) as HTMLElement;
    const poolsPanel = fixture.nativeElement.querySelector(
      '#participant-panel-pools',
    ) as HTMLElement;
    expect(playersTab.textContent).toContain('Paires');
    expect(playersPanel.hidden).toBe(false);
    expect(poolsPanel.hidden).toBe(true);

    const entry = app.tournament()!.entries[0];
    const removed = entry.members[0];
    app.removePlayer(entry.id, removed);
    app.participantName = 'Nouveau';
    fixture.detectChanges();
    playersTab.focus();
    playersTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(poolsTab);
    expect(playersPanel.hidden).toBe(true);
    expect(poolsPanel.hidden).toBe(false);
    expect(poolsTab.getAttribute('aria-selected')).toBe('true');

    playersTab.click();
    fixture.detectChanges();
    expect(playersPanel.hidden).toBe(false);
    expect(poolsPanel.hidden).toBe(true);
    expect(app.participantName).toBe('Nouveau');
    expect(app.tournament()!.unassignedPlayers).toContain(removed);
    expect(app.getEntry(entry.id)!.members).not.toContain(removed);
  });

  it('renames generated teams while preserving their players', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Tournoi par équipes';
    app.newMode = 'team';
    app.teamSize = 2;
    app.teamEventsText = 'Simple 1';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    app.createTournament();

    const [team, otherTeam] = app.tournament()!.entries;
    const originalMembers = [...team.members];
    app.updateEntryNameDraft(team.id, otherTeam.name);
    app.saveTeamName(team.id);
    expect(app.tournament()!.entries[0].name).toBe(team.name);
    expect(app.message()).toContain('porte déjà ce nom');

    app.updateEntryNameDraft(team.id, 'Les Smashs');
    app.saveTeamName(team.id);
    expect(app.tournament()!.entries[0].name).toBe('Les Smashs');
    expect(app.tournament()!.entries[0].members).toEqual(originalMembers);
  });

  it('keeps pool matches within manually assigned pools', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Tournoi en poules';
    app.newFormat = 'pools';
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    app.createTournament();
    const entries = app.tournament()!.entries;
    app.assignPool(entries[3].id, '2');
    app.startTournament();
    expect(app.tournament()?.status).toBe('setup');
    expect(app.message()).toContain('de 4 à 6');

    app.assignPool(entries[4].id, '1');
    app.startTournament();

    const matches = app.tournament()!.matches;
    expect(matches).toHaveLength(2);
    expect(app.getEntry(entries[3].id)?.pool).toBe(2);
    expect(app.getEntry(entries[4].id)?.pool).toBe(1);
    expect(
      matches.every((match) => app.getEntry(match.a)?.pool === app.getEntry(match.b)?.pool),
    ).toBe(true);
  });

  it('calculates balanced pool counts from the entrant count', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Tournoi à 13';
    app.newFormat = 'pools';
    app.newRoster = Array.from({ length: 13 }, (_, index) => `Joueur ${index + 1}`).join('\n');

    app.createTournament();

    expect(app.tournament()?.poolCount).toBe(3);
    expect(app.poolSummaries.map((pool) => pool.count)).toEqual([5, 4, 4]);
  });

  it('updates the setup duration estimate when pool assignments change', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Tournoi en poules';
    app.newFormat = 'pools';
    app.newScoring = 'one-set';
    app.newCourts = 20;
    app.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    app.createTournament();

    expect(app.tournamentEstimatedMatchCount).toBe(12);
    expect(app.tournamentEstimatedDurationMinutes).toBe(24);

    const entry = app.tournament()!.entries[0];
    app.assignPool(entry.id, '2');
    expect(app.tournamentEstimatedMatchCount).toBe(13);
    expect(app.tournamentEstimatedDurationMinutes).toBe(40);
  });

  it('rejects pool counts that cannot fit four to six entrants per pool', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.newName = 'Tournoi impossible';
    app.newFormat = 'pools';
    app.newRoster = 'Joueur 1\nJoueur 2\nJoueur 3\nJoueur 4\nJoueur 5\nJoueur 6\nJoueur 7';

    app.createTournament();

    expect(app.tournament()).toBeNull();
    expect(app.message()).toContain('poules de 4 à 6');
  });
});
