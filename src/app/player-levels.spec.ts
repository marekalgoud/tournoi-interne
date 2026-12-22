import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { CreationFormComponent } from './components/creation-form/creation-form';
import { ParticipantEditorComponent } from './components/participant-editor/participant-editor';
import { TournamentCreationService } from './tournament-creation.service';
import { PlayerLevel } from './tournament.model';
import { TournamentRepository } from './tournament.repository';
import { TournamentRules } from './tournament.rules';
import { TournamentStore } from './tournament.store';

describe('Player levels', () => {
  beforeEach(() => {
    localStorage.removeItem('badachaz.tournament.v1');
    localStorage.removeItem('badachaz.tournaments.v1');
    localStorage.removeItem('badachaz.roster-draft.v1');
    localStorage.removeItem('badachaz.roster-levels.v1');
    TestBed.configureTestingModule({
      imports: [CreationFormComponent],
      providers: [provideRouter([])],
    });
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  it('assigns levels to selected draft players and restores the result', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.goToPlayers();
    const fixture = TestBed.createComponent(CreationFormComponent);
    creation.newPlayerName = 'Alice';
    creation.addDraftPlayer();
    creation.newPlayerName = 'Bob';
    creation.addDraftPlayer();
    fixture.detectChanges();
    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    const alice = root.querySelector('input[aria-label="Sélectionner Alice"]') as HTMLInputElement;
    const bob = root.querySelector('input[aria-label="Sélectionner Bob"]') as HTMLInputElement;
    const button = (text: string) =>
      [...root.querySelectorAll('app-player-level-editor button')].find(
        (item) => item.textContent?.trim() === text,
      ) as HTMLButtonElement;
    expect(button('Niveau 5').disabled).toBe(true);
    alice.click();
    bob.click();
    fixture.detectChanges();
    expect(button('Niveau 5').disabled).toBe(false);
    button('Niveau 5').click();
    fixture.detectChanges();
    expect(creation.draftPlayerLevel('Alice')).toBe(5);
    expect(creation.draftPlayerLevel('Bob')).toBe(5);
    expect(alice.checked).toBe(false);
    expect(bob.checked).toBe(false);
    bob.click();
    fixture.detectChanges();
    button('Niveau 1').click();
    fixture.detectChanges();
    expect(creation.draftPlayerLevel('Bob')).toBe(1);
    const restored = TestBed.runInInjectionContext(() => new TournamentCreationService());
    expect(restored.newRoster).toBe('Alice\nBob');
    expect(restored.draftPlayerLevel('Alice')).toBe(5);
    expect(restored.draftPlayerLevel('Bob')).toBe(1);
    button('Tout sélectionner').click();
    fixture.detectChanges();
    button('Sans niveau').click();
    fixture.detectChanges();
    expect(creation.draftPlayerLevel('Alice')).toBeNull();
    expect(creation.draftPlayerLevel('Bob')).toBeNull();
  });

  it('prunes removed players from the selection', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.goToPlayers();
    creation.updateDraftRoster('Alice\nBob\nLou');
    const fixture = TestBed.createComponent(CreationFormComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    (root.querySelector('input[aria-label="Sélectionner Bob"]') as HTMLInputElement).click();
    fixture.detectChanges();
    (root.querySelector('button[aria-label="Supprimer Bob"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('app-player-level-editor')?.textContent).toContain('0 sélectionné');
    const button = [...root.querySelectorAll('app-player-level-editor button')].find(
      (item) => item.textContent?.trim() === 'Niveau 5',
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('removes selected draft players only after confirmation and saves the result', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.goToPlayers();
    creation.updateDraftRoster('Alice\nBob\nLou');
    creation.setDraftPlayerLevel('Alice', 5);
    creation.setDraftPlayerLevel('Bob', 2);
    creation.setDraftPlayerLevel('Lou', 3);
    const fixture = TestBed.createComponent(CreationFormComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('app-player-level-editor h3')?.textContent).toBe('Joueurs inscrits');
    const remove = [...root.querySelectorAll('app-player-level-editor button')].find(
      (button) => button.textContent?.trim() === 'Supprimer la sélection',
    ) as HTMLButtonElement;
    expect(remove.disabled).toBe(true);
    (root.querySelector('input[aria-label="Sélectionner Alice"]') as HTMLInputElement).click();
    (root.querySelector('input[aria-label="Sélectionner Bob"]') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(remove.disabled).toBe(false);
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false);
    remove.click();
    expect(creation.draftPlayers).toEqual(['Alice', 'Bob', 'Lou']);
    expect(remove.disabled).toBe(false);
    confirmation.mockReturnValue(true);
    remove.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(creation.draftPlayerRows).toEqual([{ name: 'Lou', level: 3 }]);
    expect(remove.disabled).toBe(true);
    expect(root.querySelector('app-player-level-editor')?.textContent).toContain('0 sélectionné');
    const restored = TestBed.runInInjectionContext(() => new TournamentCreationService());
    expect(restored.draftPlayerRows).toEqual([{ name: 'Lou', level: 3 }]);
    restored.newPlayerName = 'Alice';
    restored.addDraftPlayer();
    expect(restored.draftPlayerLevel('Alice')).toBeNull();
    confirmation.mockRestore();
  });

  it('assigns levels together to grouped players and reserves before launch', () => {
    const creation = TestBed.inject(TournamentCreationService);
    const store = TestBed.inject(TournamentStore);
    creation.newName = 'Double';
    creation.newMode = 'double';
    creation.newDraw = 'manual';
    creation.updateDraftRoster('Alice\nBob\nLou');
    creation.createTournament();
    store.groupDraft = ['Alice', 'Bob'];
    store.createGroup();
    const fixture = TestBed.createComponent(ParticipantEditorComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).not.toContain('Supprimer la sélection');
    (root.querySelector('input[aria-label="Sélectionner Alice"]') as HTMLInputElement).click();
    (root.querySelector('input[aria-label="Sélectionner Lou"]') as HTMLInputElement).click();
    fixture.detectChanges();
    const button = [...root.querySelectorAll('app-player-level-editor button')].find(
      (item) => item.textContent?.trim() === 'Niveau 4',
    ) as HTMLButtonElement;
    button.click();
    fixture.detectChanges();
    expect(store.playerLevel('Alice')).toBe(4);
    expect(store.playerLevel('Lou')).toBe(4);
    expect(store.playerLevel('Bob')).toBeNull();
    TestBed.tick();
    const restored = TestBed.runInInjectionContext(() => new TournamentStore());
    expect(restored.playerLevel('Alice')).toBe(4);
    expect(restored.playerLevel('Lou')).toBe(4);
  });

  it('balances doubles and teams, including players without a level', () => {
    const rules = TestBed.inject(TournamentRules);
    const players = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const values: PlayerLevel[] = [5, 5, 4, 4, 2, 2, 1, 1];
    const levels = players.map((name, index) => ({ name, level: values[index] }));
    for (const size of [2, 4]) {
      for (let attempt = 0; attempt < 20; attempt++) {
        const balanced = rules.balancedPlayers(players, size, levels);
        const totals = Array.from({ length: players.length / size }, (_, index) =>
          balanced
            .slice(index * size, (index + 1) * size)
            .reduce((sum, player) => sum + (rules.playerLevel(levels, player) ?? 3), 0),
        );
        expect(new Set(balanced)).toEqual(new Set(players));
        expect(Math.max(...totals) - Math.min(...totals)).toBe(0);
      }
    }
    const partial = levels.filter((item) => item.name === 'A' || item.name === 'G');
    const balanced = rules.balancedPlayers(['A', 'G', 'C', 'D'], 2, partial);
    expect(
      balanced.slice(0, 2).reduce((sum, name) => sum + (rules.playerLevel(partial, name) ?? 3), 0),
    ).toBe(6);
  });

  it('saves levels with the tournament and uses updated levels when redrawing doubles', () => {
    const creation = TestBed.inject(TournamentCreationService);
    const store = TestBed.inject(TournamentStore);
    creation.newName = 'Double';
    creation.newMode = 'double';
    creation.updateDraftRoster('Alice\nBob\nCamille\nLou');
    creation.setDraftPlayerLevel('Alice', 5);
    creation.setDraftPlayerLevel('Bob', 5);
    creation.setDraftPlayerLevel('Camille', 1);
    creation.setDraftPlayerLevel('Lou', 1);
    creation.createTournament();
    const totals = () =>
      store
        .tournament()!
        .entries.map((entry) =>
          entry.members.reduce((sum, member) => sum + (store.playerLevel(member) ?? 3), 0),
        );
    expect(totals()).toEqual([6, 6]);
    store.setPlayerLevel('Bob', 1);
    store.setPlayerLevel('Camille', 5);
    store.redrawDoubles();
    expect(totals()).toEqual([6, 6]);
    TestBed.tick();
    const restored = TestBed.runInInjectionContext(() => new TournamentStore());
    expect(restored.playerLevel('Camille')).toBe(5);
    expect(restored.playerLevel('Bob')).toBe(1);
  });

  it('uses the levels when creating teams and retains randomly selected reserves', () => {
    const creation = TestBed.inject(TournamentCreationService);
    const store = TestBed.inject(TournamentStore);
    creation.newName = 'Équipes';
    creation.newMode = 'team';
    creation.teamSize = 4;
    creation.updateDraftRoster('A\nB\nC\nD\nE\nF\nG\nH');
    const levels: PlayerLevel[] = [5, 5, 4, 4, 2, 2, 1, 1];
    creation.draftPlayers.forEach((name, index) =>
      creation.setDraftPlayerLevel(name, levels[index]),
    );
    creation.createTournament();
    expect(store.tournament()!.entries).toHaveLength(2);
    expect(
      store
        .tournament()!
        .entries.map((entry) =>
          entry.members.reduce((sum, member) => sum + (store.playerLevel(member) ?? 3), 0),
        ),
    ).toEqual([12, 12]);

    creation.newName = 'Avec réserve';
    creation.newMode = 'team';
    creation.teamSize = 4;
    creation.updateDraftRoster('A\nB\nC\nD\nE\nF\nG\nH\nI');
    creation.draftPlayers.forEach((name) => creation.setDraftPlayerLevel(name, 5));
    creation.createTournament();
    const reserve = store.tournament()!.unassignedPlayers;
    expect(reserve).toHaveLength(1);
    expect(store.playerLevel(reserve[0])).toBe(5);
    expect(store.tournament()!.playerLevels).toHaveLength(9);
  });

  it('keeps levels when moving players and removes them only when players are deleted', () => {
    const creation = TestBed.inject(TournamentCreationService);
    const store = TestBed.inject(TournamentStore);
    creation.newName = 'Double';
    creation.newMode = 'double';
    creation.newDraw = 'manual';
    creation.updateDraftRoster('Alice\nBob\nCamille\nLou');
    creation.setDraftPlayerLevel('Alice', 5);
    creation.createTournament();
    store.groupDraft = ['Alice', 'Bob'];
    store.createGroup();
    const entry = store.tournament()!.entries[0];
    expect(store.playerLevel('Alice')).toBe(5);
    store.removePlayer(entry.id, 'Alice');
    expect(store.playerLevel('Alice')).toBe(5);
    store.assignmentDrafts[entry.id] = 'Alice';
    store.assignPlayer(entry.id);
    expect(store.playerLevel('Alice')).toBe(5);
    store.removePlayer(entry.id, 'Alice');
    store.removeUnassignedPlayer('Alice');
    expect(store.playerLevel('Alice')).toBeNull();
    expect(TestBed.inject(TournamentRepository).validate(store.tournament()).playerLevels).toEqual(
      [],
    );
  });

  it('accepts old saves and rejects invalid or unknown player levels', () => {
    const creation = TestBed.inject(TournamentCreationService);
    const store = TestBed.inject(TournamentStore);
    const repository = TestBed.inject(TournamentRepository);
    creation.newName = 'Simple';
    creation.newRoster = 'Alice\nBob';
    creation.createTournament();
    const saved = { ...store.tournament()! };
    delete saved.playerLevels;
    expect(repository.validate(saved).playerLevels).toEqual([]);
    expect(() =>
      repository.validate({ ...saved, playerLevels: [{ name: 'Alice', level: 6 }] }),
    ).toThrow();
    expect(() =>
      repository.validate({ ...saved, playerLevels: [{ name: 'Lou', level: 1 }] }),
    ).toThrow();
    expect(() =>
      repository.validate({
        ...saved,
        playerLevels: [
          { name: 'Alice', level: 1 },
          { name: 'alice', level: 2 },
        ],
      }),
    ).toThrow();
  });
});
