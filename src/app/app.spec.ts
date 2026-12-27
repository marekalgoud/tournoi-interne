import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ParticipantsPage } from './pages/participants/participants';
import { TournamentStore } from './tournament.store';
import { TournamentCreationService } from './tournament-creation.service';

function freshStore(): TournamentStore {
  return TestBed.runInInjectionContext(() => new TournamentStore());
}

function freshCreation(): TournamentCreationService {
  return TestBed.runInInjectionContext(() => new TournamentCreationService());
}

describe('App', () => {
  beforeEach(async () => {
    localStorage.removeItem('badachaz.tournament.v1');
    localStorage.removeItem('badachaz.tournaments.v1');
    localStorage.removeItem('badachaz.roster-draft.v1');
    localStorage.removeItem('badachaz.roster-levels.v1');
    await TestBed.configureTestingModule({
      imports: [ParticipantsPage],
      providers: [provideRouter([{ path: '**', component: ParticipantsPage }])],
    }).compileComponents();
  });

  it('creates a tournament and generates the first Swiss round', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi du club';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha';

    creation.createTournament();
    expect(app.tournament()?.entries).toHaveLength(4);
    app.startTournament();

    expect(app.tournament()?.status).toBe('running');
    expect(app.tournament()?.matches).toHaveLength(2);
  });

  it('preserves the player draft when returning home during creation', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.updateDraftRoster('Alice\nCamille');
    creation.goToTournamentConfiguration();
    creation.goHome();
    expect(creation.creationStep()).toBe('details');
    expect(creation.newRoster).toBe('Alice\nCamille');
  });

  it('keeps the tournament accessible if its stored data cannot be deleted', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.newRoster = 'Alice\nCamille';
    creation.createTournament();
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key) => {
      if (key === 'badachaz.tournaments.v1') throw new Error('Stockage indisponible');
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      app.deleteTournament(app.tournament()!.id);
      expect(app.tournament()?.name).toBe('Tournoi');
      expect(app.message()).toContain('Impossible de sauvegarder');
    } finally {
      setItem.mockRestore();
      consoleError.mockRestore();
    }
  });

  it('requires a decisive point for a tied timed set', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi chrono';
    creation.newScoring = 'time';
    creation.newRoster = 'Alice\nCamille';
    creation.createTournament();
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

  it('updates match scores from Web Awesome input events', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.newRoster = 'Alice\nCamille';
    creation.createTournament();
    app.startTournament();
    const match = app.tournament()!.matches[0];
    app.startMatch(match.id);
    const input = document.createElement('wa-input');
    input.addEventListener('input', (event) => app.updateScoreFromInput(event, match.id, 0, 'a'));
    input.value = '21';
    input.dispatchEvent(new Event('input'));
    expect(app.tournament()!.matches[0].sets[0].a).toBe(21);
    input.value = '';
    input.dispatchEvent(new Event('input'));
    expect(app.tournament()!.matches[0].sets[0].a).toBeNull();
  });

  it('estimates pool duration from match count, court count, and scoring format', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newFormat = 'pools';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    creation.newCourts = 3;
    creation.newScoring = 'one-set';

    expect(creation.draftEstimatedMatchCount).toBe(12);
    expect(creation.draftMatchDurationMinutes).toBe(8);
    expect(creation.draftEstimatedDurationMinutes).toBe(32);

    creation.newScoring = 'sets';
    expect(creation.draftEstimatedDurationMinutes).toBe(80);

    creation.newScoring = 'time';
    creation.newTimedMinutes = 10;
    expect(creation.draftEstimatedDurationMinutes).toBe(40);

    creation.newCourts = 20;
    creation.newScoring = 'one-set';
    expect(creation.draftEstimatedDurationMinutes).toBe(24);
  });

  it('estimates Swiss duration using the planned round count', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie\nAlex\nSam';
    creation.newCourts = 4;
    creation.newPlannedRounds = 3;

    expect(creation.draftEstimatedMatchCount).toBe(15);
    expect(creation.draftEstimatedDurationMinutes).toBe(120);

    creation.createTournament();
    expect(app.tournamentEstimatedDurationMinutes).toBe(120);
  });

  it('finishes a one-set match from a decisive set score', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.newScoring = 'one-set';
    creation.newRoster = 'Alice\nCamille';
    creation.createTournament();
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
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.creationStep.set('players');
    creation.newRoster = 'Alice';
    creation.goToTournamentConfiguration();
    expect(creation.creationStep()).toBe('players');
    expect(app.message()).toContain('au moins deux participants');

    creation.newRoster = 'Alice\nCamille';
    creation.goToTournamentConfiguration();
    expect(creation.creationStep()).toBe('configuration');
  });

  it('adds players individually and preserves the editable list on reload', () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.updateDraftRoster('Alice\nCamille');
    creation.newPlayerName = '  Morgan  ';
    expect(creation.addDraftPlayer()).toBe(true);
    expect(creation.newRoster).toBe('Alice\nCamille\nMorgan');
    expect(creation.newPlayerName).toBe('');

    creation.newPlayerName = 'ALICE';
    expect(creation.addDraftPlayer()).toBe(true);
    expect(creation.rosterNotice()).toContain('1 doublon ignoré');
    expect(creation.newRoster).toBe('Alice\nCamille\nMorgan');

    const restored = freshCreation();
    expect(restored.newRoster).toBe('Alice\nCamille\nMorgan');
    restored.updateDraftRoster('Alice\nMorgan');
    expect(localStorage.getItem('badachaz.roster-draft.v1')).toBe('Alice\nMorgan');
  });

  it('includes a pending individual player when moving to configuration', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newPlayerName = 'Alice';
    creation.addDraftPlayer();
    creation.newPlayerName = 'Camille';
    creation.goToTournamentConfiguration();

    expect(creation.creationStep()).toBe('configuration');
    expect(creation.newRoster).toBe('Alice\nCamille');
    expect(creation.newPlayerName).toBe('');
  });

  it('forms doubles from the registered players', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi en double';
    creation.newMode = 'double';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    creation.createTournament();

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
    const fixture = TestBed.createComponent(ParticipantsPage);
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Simple';
    creation.newRoster = 'Alice\nCamille';
    creation.createTournament();
    for (const entry of [...app.tournament()!.entries]) {
      app.removePlayer(entry.id, entry.members[0]);
    }
    app.startTournament();
    expect(app.tournament()?.status).toBe('setup');
    expect(app.message()).toContain('au moins deux');
    fixture.detectChanges();

    const restored = freshStore();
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
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Double';
    creation.newMode = 'double';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    creation.createTournament();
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
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Doubles en poules';
    creation.newMode = 'double';
    creation.newFormat = 'pools';
    creation.newRoster = Array.from({ length: 16 }, (_, index) => `Joueur ${index + 1}`).join('\n');
    creation.createTournament();
    const entries = app.tournament()!.entries;
    app.assignPool(entries[0].id, '2');
    app.assignPool(entries[4].id, '1');
    const poolsById = app.tournament()!.entries.map(({ id, pool }) => ({ id, pool }));

    app.redrawDoubles();
    expect(app.tournament()!.entries.map(({ id, pool }) => ({ id, pool }))).toEqual(poolsById);
    expect(app.tournament()!.entries.every((entry) => entry.members.length === 2)).toBe(true);
  });

  it('keeps empty teams until filled or explicitly removed', () => {
    const fixture = TestBed.createComponent(ParticipantsPage);
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Équipes';
    creation.newMode = 'team';
    creation.teamSize = 2;
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    creation.createTournament();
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
    expect(freshStore().getEntry(first.id)?.members).toEqual([]);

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
    const fixture = TestBed.createComponent(ParticipantsPage);
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Double manuel';
    creation.newMode = 'double';
    creation.newDraw = 'manual';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha\nLou';
    creation.createTournament();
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

    const restored = freshStore();
    expect(restored.tournament()!.unassignedPlayers).toEqual(['Lou']);
    expect(restored.tournament()!.status).toBe('running');
  });

  it('keeps an odd player available after a random draw and allows their removal', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Double';
    creation.newMode = 'double';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha\nLou';
    creation.createTournament();
    expect(app.tournament()!.entries).toHaveLength(2);
    expect(app.tournament()!.unassignedPlayers).toHaveLength(1);
    const reserve = app.tournament()!.unassignedPlayers[0];
    app.removeUnassignedPlayer(reserve);
    expect(app.tournament()!.unassignedPlayers).toEqual([]);
    expect(app.tournament()!.entries.flatMap((entry) => entry.members)).not.toContain(reserve);
  });

  it('creates manual teams in pools and redistributes them when the pool count changes', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Équipes en poules';
    creation.newMode = 'team';
    creation.newDraw = 'manual';
    creation.newFormat = 'pools';
    creation.newRoster = Array.from({ length: 8 }, (_, index) => `Joueur ${index + 1}`).join('\n');
    creation.createTournament();

    for (let index = 1; index <= 8; index++) {
      app.groupDraft = [`Joueur ${index}`, ''];
      app.createGroup();
    }
    expect(app.poolSummaries.map((pool) => pool.count)).toEqual([4, 4]);
    app.startTournament();
    expect(app.tournament()!.status).toBe('running');
  });

  it('keeps players left over by a random team draw as reserves', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Équipes';
    creation.newMode = 'team';
    creation.teamSize = 2;
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha\nLou';
    creation.createTournament();
    expect(app.tournament()!.entries).toHaveLength(2);
    expect(app.tournament()!.unassignedPlayers).toHaveLength(1);
    app.startTournament();
    expect(app.tournament()!.status).toBe('running');
  });

  it('restores legacy saves and rejects duplicate available players', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Double';
    creation.newMode = 'double';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    creation.createTournament();
    const saved = JSON.parse(JSON.stringify(app.tournament()));
    delete saved.unassignedPlayers;
    localStorage.removeItem('badachaz.tournaments.v1');
    localStorage.setItem('badachaz.tournament.v1', JSON.stringify(saved));
    expect(freshStore().tournament()!.unassignedPlayers).toEqual([]);

    saved.unassignedPlayers = [saved.entries[0].members[0]];
    localStorage.removeItem('badachaz.tournaments.v1');
    localStorage.setItem('badachaz.tournament.v1', JSON.stringify(saved));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const invalid = freshStore();
      expect(invalid.tournament()).toBeNull();
      expect(invalid.message()).toContain('illisible');
    } finally {
      consoleError.mockRestore();
    }
  });

  it('preserves manual pool assignments when the number of pools does not change', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Poules';
    creation.newFormat = 'pools';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    creation.createTournament();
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
    const fixture = TestBed.createComponent(ParticipantsPage);
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Poules';
    creation.newFormat = 'pools';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    creation.createTournament();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('wa-tab-group').dispatchEvent(
      new CustomEvent('wa-tab-show', { detail: { name: 'pools' } }),
    );
    fixture.detectChanges();

    const entry = app.tournament()!.entries[0];
    const move = fixture.nativeElement.querySelector(
      `[data-entry-id="${entry.id}"][data-pool-move="1"]`,
    ) as HTMLButtonElement;
    move.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    fixture.detectChanges();
    expect(app.getEntry(entry.id)?.pool).toBe(2);
    expect(app.poolSummaries.map((pool) => pool.count)).toEqual([3, 5]);
    expect(fixture.nativeElement.querySelector('app-pool-board [aria-live]').textContent).toContain('poule 2');
    app.participantTab.set('players');
    app.startTournament();
    expect(app.tournament()!.status).toBe('setup');
    expect(app.message()).toContain('de 4 à 6');
    expect(app.participantTab()).toBe('pools');
    fixture.detectChanges();

    const moveBack = fixture.nativeElement.querySelector(
      `[data-entry-id="${entry.id}"][data-pool-move="-1"]`,
    ) as HTMLButtonElement;
    moveBack.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    fixture.detectChanges();
    expect(app.poolSummaries.map((pool) => pool.count)).toEqual([4, 4]);
    expect(freshStore().getEntry(entry.id)?.pool).toBe(1);
    app.startTournament();
    expect(app.tournament()!.status).toBe('running');
  });

  it('switches between participant and pool tabs without losing composition or input', () => {
    const fixture = TestBed.createComponent(ParticipantsPage);
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Doubles en poules';
    creation.newMode = 'double';
    creation.newFormat = 'pools';
    creation.newRoster = Array.from({ length: 8 }, (_, index) => `Joueur ${index + 1}`).join('\n');
    creation.createTournament();
    fixture.detectChanges();

    const playersTab = fixture.nativeElement.querySelector(
      '#participant-tab-players',
    ) as HTMLElement;
    const tabs = fixture.nativeElement.querySelector('wa-tab-group') as HTMLElement & { active: string };
    expect(playersTab.textContent).toContain('Paires');
    expect(tabs.active).toBe('players');

    const entry = app.tournament()!.entries[0];
    const removed = entry.members[0];
    app.removePlayer(entry.id, removed);
    app.participantName = 'Nouveau';
    fixture.detectChanges();
    tabs.dispatchEvent(new CustomEvent('wa-tab-show', { detail: { name: 'pools' } }));
    fixture.detectChanges();
    expect(app.participantTab()).toBe('pools');
    expect(tabs.active).toBe('pools');

    tabs.dispatchEvent(new CustomEvent('wa-tab-show', { detail: { name: 'players' } }));
    fixture.detectChanges();
    expect(app.participantTab()).toBe('players');
    expect(tabs.active).toBe('players');
    expect(app.participantName).toBe('Nouveau');
    expect(app.tournament()!.unassignedPlayers).toContain(removed);
    expect(app.getEntry(entry.id)!.members).not.toContain(removed);
  });

  it('renames generated teams while preserving their players', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi par équipes';
    creation.newMode = 'team';
    creation.teamSize = 2;
    creation.teamEventsText = 'Simple 1';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    creation.createTournament();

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
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi en poules';
    creation.newFormat = 'pools';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    creation.createTournament();
    const entries = app.tournament()!.entries;
    app.assignPool(entries[3].id, '2');
    app.startTournament();
    expect(app.tournament()?.status).toBe('setup');
    expect(app.message()).toContain('de 4 à 6');

    app.assignPool(entries[4].id, '1');
    app.startTournament();

    const matches = app.tournament()!.matches;
    expect(matches).toHaveLength(12);
    expect(app.getEntry(entries[3].id)?.pool).toBe(2);
    expect(app.getEntry(entries[4].id)?.pool).toBe(1);
    expect(
      matches.every((match) => app.getEntry(match.a)?.pool === app.getEntry(match.b)?.pool),
    ).toBe(true);
  });

  it('calculates balanced pool counts from the entrant count', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi à 13';
    creation.newFormat = 'pools';
    creation.newRoster = Array.from({ length: 13 }, (_, index) => `Joueur ${index + 1}`).join('\n');

    creation.createTournament();

    expect(app.tournament()?.poolCount).toBe(3);
    expect(app.poolSummaries.map((pool) => pool.count)).toEqual([5, 4, 4]);
  });

  it('updates the setup duration estimate when pool assignments change', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi en poules';
    creation.newFormat = 'pools';
    creation.newScoring = 'one-set';
    creation.newCourts = 20;
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    creation.createTournament();

    expect(app.tournamentEstimatedMatchCount).toBe(12);
    expect(app.tournamentEstimatedDurationMinutes).toBe(24);

    const entry = app.tournament()!.entries[0];
    app.assignPool(entry.id, '2');
    expect(app.tournamentEstimatedMatchCount).toBe(13);
    expect(app.tournamentEstimatedDurationMinutes).toBe(40);
  });

  it('rejects pool counts that cannot fit four to six entrants per pool', () => {
    const app = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi impossible';
    creation.newFormat = 'pools';
    creation.newRoster = 'Joueur 1\nJoueur 2\nJoueur 3\nJoueur 4\nJoueur 5\nJoueur 6\nJoueur 7';

    creation.createTournament();

    expect(app.tournament()).toBeNull();
    expect(app.message()).toContain('poules de 4 à 6');
  });
});
