import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TournamentCreationService } from './tournament-creation.service';
import { TournamentStore } from './tournament.store';

describe('Draft player registration', () => {
  beforeEach(() => {
    localStorage.removeItem('badachaz.roster-draft.v1');
    localStorage.removeItem('badachaz.roster-levels.v1');
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('adds players with levels, ignores duplicates and persists removals', () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newPlayerName = 'Alice';
    creation.newPlayerLevel = 5;
    creation.addDraftPlayer();
    creation.newPlayerGroup = 'alice\nBob\nbob\nLou';
    creation.newGroupLevel = 2;
    creation.addDraftGroup();
    expect(creation.draftPlayerRows).toEqual([
      { name: 'Alice', level: 5 },
      { name: 'Bob', level: 2 },
      { name: 'Lou', level: 2 },
    ]);
    expect(creation.rosterNotice()).toContain('2 doublons ignorés');
    creation.removeDraftPlayer('Bob');
    const restored = TestBed.runInInjectionContext(() => new TournamentCreationService());
    expect(restored.draftPlayerRows).toEqual([
      { name: 'Alice', level: 5 },
      { name: 'Lou', level: 2 },
    ]);
    restored.newPlayerName = 'Bob';
    restored.newPlayerLevel = null;
    restored.addDraftPlayer();
    expect(restored.draftPlayerLevel('Bob')).toBeNull();
  });

  it('imports atomically and merges with players added while reading', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.creationStep.set('players');
    creation.newPlayerName = 'Alice';
    creation.newPlayerLevel = 4;
    creation.addDraftPlayer();
    await creation.importDraftPlayers({ text: async () => 'Bob;2\nLou;9' } as File);
    expect(creation.draftPlayers).toEqual(['Alice']);
    expect(creation.message()).toContain('2');
    let finish!: (value: string) => void;
    const pending = creation.importDraftPlayers({
      text: () => new Promise<string>((resolve) => (finish = resolve)),
    } as File);
    creation.newPlayerName = 'Bob';
    creation.newPlayerLevel = 3;
    creation.addDraftPlayer();
    creation.goToTournamentConfiguration();
    expect(creation.creationStep()).toBe('players');
    finish('nom;niveau\nBob;5\nLou;');
    await pending;
    expect(creation.draftPlayerRows).toEqual([
      { name: 'Alice', level: 4 },
      { name: 'Bob', level: 3 },
      { name: 'Lou', level: null },
    ]);
    expect(creation.rosterNotice()).toContain('1 doublon ignoré');
  });

  it('includes pending individual and group entries when continuing', () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newPlayerName = 'Alice';
    creation.newPlayerLevel = 4;
    creation.newPlayerGroup = 'Bob\nLou';
    creation.newGroupLevel = 1;
    creation.goToTournamentConfiguration();
    expect(creation.creationStep()).toBe('configuration');
    expect(creation.draftPlayerRows).toEqual([
      { name: 'Alice', level: 4 },
      { name: 'Bob', level: 1 },
      { name: 'Lou', level: 1 },
    ]);
  });

  it('reports read failures without changing the saved players', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newPlayerName = 'Alice';
    creation.addDraftPlayer();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await creation.importDraftPlayers({
      text: () => Promise.reject(new Error('read failure')),
    } as File);
    expect(creation.draftPlayers).toEqual(['Alice']);
    expect(creation.message()).toContain('Impossible de lire');
    expect(creation.importingPlayers()).toBe(false);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('requires a name before participants and preserves the chosen format', () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.goToPlayers();
    expect(creation.creationStep()).toBe('details');
    expect(creation.nameError()).toContain('nom');
    expect(creation.message()).toBe('');
    creation.newName = 'Tournoi';
    creation.newFormat = 'pools';
    creation.goToPlayers();
    expect(creation.creationStep()).toBe('players');
    expect(creation.nameError()).toBe('');
    expect(creation.newFormat).toBe('pools');
  });

  it('creates existing pairs during the wizard and imports others with player levels', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.newMode = 'double';
    creation.newDraw = 'manual';
    creation.goToPlayers();
    creation.newPlayerGroup = 'Alice\nBob\nRéserve';
    creation.newGroupLevel = 3;
    creation.addDraftGroup();
    creation.groupPlayers = ['Alice', 'Bob'];
    creation.addDraftTeam();
    creation.removeDraftPlayer('Alice');
    expect(creation.draftPlayers).toContain('Alice');
    expect(creation.message()).toContain('Retirez');

    await creation.importDraftPairs({
      text: async () => 'équipe;joueur;niveau\nVolants;Camille;5\nVolants;Lou;',
    } as File);
    expect(creation.draftGroups.map((group) => group.name)).toEqual(['Alice / Bob', 'Volants']);
    expect(creation.draftPlayerLevel('Camille')).toBe(5);
    expect(creation.draftPlayerLevel('Lou')).toBeNull();
    expect(creation.draftEntryCount).toBe(2);
    creation.goToTournamentConfiguration();
    expect(creation.creationStep()).toBe('configuration');
    creation.createTournament();
    const tournament = TestBed.inject(TournamentStore).tournament()!;
    expect(tournament.entries.map((entry) => [entry.name, entry.members])).toEqual([
      ['Alice / Bob', ['Alice', 'Bob']],
      ['Volants', ['Camille', 'Lou']],
    ]);
    expect(tournament.unassignedPlayers).toEqual(['Réserve']);
    expect(tournament.playerLevels).toContainEqual({ name: 'Camille', level: 5 });
    expect(creation.creationStep()).toBe('details');
  });

  it('rejects conflicting pair imports without changing the roster or its levels', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newMode = 'double';
    creation.newDraw = 'manual';
    creation.newPlayerGroup = 'Alice\nBob';
    creation.addDraftGroup();
    creation.groupPlayers = ['Alice', 'Bob'];
    creation.addDraftTeam();
    await creation.importDraftPairs({
      text: async () => 'A;alice;5\nA;Lou;2',
    } as File);
    expect(creation.message()).toContain('Aucune paire ajoutée');
    expect(creation.draftPlayers).toEqual(['Alice', 'Bob']);
    expect(creation.draftPlayerLevel('Alice')).toBeNull();
    expect(creation.draftGroups).toHaveLength(1);
  });

  it('builds teams with more than two players before preparing the tournament', () => {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Interclubs';
    creation.newMode = 'team';
    creation.newDraw = 'manual';
    creation.newPlayerGroup = 'Alice\nBob\nCamille\nLou';
    creation.addDraftGroup();
    creation.groupName = 'Les Volants';
    creation.groupPlayers = ['Alice', 'Bob', 'Camille'];
    creation.addDraftTeam();
    creation.groupName = 'Les Plumes';
    creation.groupPlayers = ['Lou'];
    creation.addDraftTeam();
    creation.goToTournamentConfiguration();
    expect(creation.creationStep()).toBe('configuration');
    creation.createTournament();
    expect(TestBed.inject(TournamentStore).tournament()?.entries.map((entry) => entry.members)).toEqual([
      ['Alice', 'Bob', 'Camille'], ['Lou'],
    ]);
  });
});
