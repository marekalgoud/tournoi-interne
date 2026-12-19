import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TournamentCreationService } from './tournament-creation.service';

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
});
