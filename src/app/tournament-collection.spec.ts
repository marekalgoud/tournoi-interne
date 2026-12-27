import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TournamentCreationService } from './tournament-creation.service';
import { Tournament } from './tournament.model';
import { TournamentRepository } from './tournament.repository';
import { TournamentStore } from './tournament.store';
import { HomePage } from './pages/home/home';

const collectionKey = 'badachaz.tournaments.v1';
const legacyKey = 'badachaz.tournament.v1';

function tournament(id: string): Tournament {
  return {
    id,
    name: id,
    courts: 2,
    mode: 'simple',
    format: 'swiss',
    scoring: 'one-set',
    matchDurationMinutes: 8,
    plannedRounds: 2,
    poolCount: 1,
    teamEvents: [],
    entries: [
      { id: 'a', name: 'Alice', members: ['Alice'], pool: 1 },
      { id: 'b', name: 'Bob', members: ['Bob'], pool: 1 },
    ],
    unassignedPlayers: [],
    matches: [],
    round: 0,
    byeIds: [],
    status: 'setup',
  };
}

describe('Multiple tournaments', () => {
  beforeEach(() => {
    localStorage.removeItem(collectionKey);
    localStorage.removeItem(legacyKey);
    localStorage.removeItem('badachaz.roster-draft.v1');
    localStorage.removeItem('badachaz.roster-levels.v1');
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  it('creates, switches, restores and deletes tournaments independently', () => {
    const store = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Premier';
    creation.updateDraftRoster('Alice\nBob');
    creation.createTournament();
    const firstId = store.tournament()!.id;
    store.startTournament();
    const matchId = store.tournament()!.matches[0].id;
    store.startMatch(matchId);
    store.updateScore(matchId, 0, 'a', '12');

    creation.newName = 'Second';
    creation.updateDraftRoster('Camille\nLou');
    creation.createTournament();
    const secondId = store.tournament()!.id;
    store.startTournament();
    expect(store.tournaments()).toHaveLength(2);
    expect(creation.newRoster).toBe('');

    store.resumeTournament(firstId);
    expect(store.tournament()!.matches[0].sets[0].a).toBe(12);
    store.finishTournament();
    store.resumeTournament(secondId);
    TestBed.tick();

    const restored = TestBed.runInInjectionContext(() => new TournamentStore());
    expect(restored.tournaments().map((item) => item.status)).toEqual(['finished', 'running']);
    expect(restored.tournament()?.id).toBe(secondId);
    expect(restored.tournaments()[0].matches[0].sets[0].a).toBe(12);

    store.deleteTournament(firstId);
    expect(store.tournaments().map((item) => item.id)).toEqual([secondId]);
    expect(store.tournament()?.id).toBe(secondId);
    expect(JSON.parse(localStorage.getItem(collectionKey)!).tournaments).toHaveLength(1);
    store.deleteTournament(secondId);
    expect(store.tournament()).toBeNull();
    expect(store.tournaments()).toEqual([]);
  });

  it('exports the chosen tournament from its card without switching the active tournament', async () => {
    const store = TestBed.inject(TournamentStore);
    store.prepareTournament(tournament('Premier'));
    store.prepareTournament(tournament('Second'));
    store.setPlayerLevel('Alice', 5);
    const fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();

    const blobs: Blob[] = [];
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      if (blob instanceof Blob) blobs.push(blob);
      return 'blob:export';
    });

    URL.revokeObjectURL = vi.fn();
    const filenames: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      filenames.push(this.download);
    });
    try {
      const buttons = fixture.nativeElement.querySelectorAll('wa-button[aria-label^="Exporter le tournoi "]') as NodeListOf<HTMLElement>;
      expect(buttons).toHaveLength(2);
      buttons[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      buttons[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const readBlob = (blob: Blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(reader.error);
          reader.readAsText(blob);
        });
      expect(JSON.parse(await readBlob(blobs[0]))).toEqual(tournament('Premier'));
      expect(JSON.parse(await readBlob(blobs[1]))).toEqual(store.tournament());
      expect(JSON.parse(await readBlob(blobs[1])).playerLevels).toEqual([{ name: 'Alice', level: 5 }]);
      expect(filenames).toEqual(['premier.json', 'second.json']);
      expect(store.tournament()?.id).toBe('Second');
      expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
    } finally {
      click.mockRestore();
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });

  it('confirms deletion of the selected tournament without deleting the active one', async () => {
    const store = TestBed.inject(TournamentStore);
    store.prepareTournament(tournament('Premier'));
    store.prepareTournament(tournament('Second'));
    const fixture = TestBed.createComponent(HomePage);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector('wa-button[aria-label="Supprimer le tournoi Premier"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.whenStable();
    const dialog = root.querySelector('wa-dialog')!;
    expect(dialog.textContent).toContain('Premier');
    expect(dialog.textContent).not.toContain('Second');
    dialog.querySelector('wa-button[variant="danger"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.whenStable();
    expect(store.tournaments().map((item) => item.id)).toEqual(['Second']);
    expect(store.tournament()?.id).toBe('Second');
    expect(JSON.parse(localStorage.getItem(collectionKey)!).tournaments.map((item: Tournament) => item.id))
      .toEqual(['Second']);
  });

  it('migrates the former save and retains it if migration fails', () => {
    const repository = TestBed.inject(TournamentRepository);
    const original = JSON.stringify(tournament('Ancien'));
    localStorage.setItem(legacyKey, original);
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Stockage indisponible');
    });
    expect(() => repository.load()).toThrow();
    expect(localStorage.getItem(legacyKey)).toBe(original);
    setItem.mockRestore();
    expect(repository.load().tournaments[0].name).toBe('Ancien');
    expect(localStorage.getItem(legacyKey)).toBeNull();
    expect(JSON.parse(localStorage.getItem(collectionKey)!).activeId).toBe('Ancien');
  });

  it('does not overwrite an unreadable collection', () => {
    localStorage.setItem(collectionKey, 'données invalides');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Nouveau';
    creation.newRoster = 'Alice\nBob';
    creation.createTournament();
    TestBed.tick();
    expect(store.tournament()).toBeNull();
    expect(store.message()).toContain('illisible');
    expect(localStorage.getItem(collectionKey)).toBe('données invalides');
  });

  it('does not overwrite updates made in another tab', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = TestBed.inject(TournamentStore);
    TestBed.tick();
    const otherTab = new TournamentRepository();
    otherTab.load();
    otherTab.save({ tournaments: [tournament('Autre onglet')], activeId: 'Autre onglet' });

    expect(store.prepareTournament(tournament('Brouillon'))).toBe(false);
    expect(store.message()).toContain('autre onglet');
    expect(JSON.parse(localStorage.getItem(collectionKey)!).tournaments[0].name).toBe(
      'Autre onglet',
    );
  });

  it('imports another tournament and asks before replacing an existing one', async () => {
    const store = TestBed.inject(TournamentStore);
    store.prepareTournament(tournament('Premier'));
    const makeEvent = (item: Tournament) =>
      ({
        target: { files: [{ text: async () => JSON.stringify(item) }], value: 'file' },
      }) as unknown as Event;
    await store.importTournament(makeEvent(tournament('Second')));
    expect(store.tournaments().map((item) => item.name)).toEqual(['Premier', 'Second']);
    const confirm = vi
      .spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const updated = { ...tournament('Premier'), name: 'Version importée' };
    await store.importTournament(makeEvent(updated));
    expect(store.tournaments().find((item) => item.id === 'Premier')?.name).toBe('Premier');
    await store.importTournament(makeEvent(updated));
    expect(store.tournaments().find((item) => item.id === 'Premier')?.name).toBe(
      'Version importée',
    );
    expect(store.tournaments()).toHaveLength(2);
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});
