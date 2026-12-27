import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { CreationFormComponent } from './components/creation-form/creation-form';
import { ParticipantEditorComponent } from './components/participant-editor/participant-editor';
import { TournamentCreationService } from './tournament-creation.service';
import { PlayerLevel } from './tournament.model';
import { TournamentRepository } from './tournament.repository';
import { TournamentRules } from './tournament.rules';
import { TournamentStore } from './tournament.store';
import { selectValue } from './webawesome-form-controls';
import type WaCheckbox from '@awesome.me/webawesome/dist/components/checkbox/checkbox.js';
import type WaInput from '@awesome.me/webawesome/dist/components/input/input.js';
import type WaSelect from '@awesome.me/webawesome/dist/components/select/select.js';
import type WaIcon from '@awesome.me/webawesome/dist/components/icon/icon.js';

function checkbox(root: HTMLElement, name: string): WaCheckbox {
  return [...root.querySelectorAll('wa-checkbox')].find((item) => item.textContent?.trim() === name) as WaCheckbox;
}

function toggleCheckbox(item: WaCheckbox): void {
  item.checked = !item.checked;
  item.dispatchEvent(new Event('change', { bubbles: true }));
}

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
    const alice = checkbox(root, 'Alice');
    const bob = checkbox(root, 'Bob');
    const button = (text: string) =>
      [...root.querySelectorAll('app-player-level-editor wa-button')].find(
        (item) => item.textContent?.trim() === text,
      ) as HTMLButtonElement;
    expect(button('Niveau 5').disabled).toBe(true);
    toggleCheckbox(alice);
    toggleCheckbox(bob);
    fixture.detectChanges();
    expect(button('Niveau 5').disabled).toBe(false);
    button('Niveau 5').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(creation.draftPlayerLevel('Alice')).toBe(5);
    expect(creation.draftPlayerLevel('Bob')).toBe(5);
    expect(alice.checked).toBe(false);
    expect(bob.checked).toBe(false);
    toggleCheckbox(bob);
    fixture.detectChanges();
    button('Niveau 1').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(creation.draftPlayerLevel('Bob')).toBe(1);
    const restored = TestBed.runInInjectionContext(() => new TournamentCreationService());
    expect(restored.newRoster).toBe('Alice\nBob');
    expect(restored.draftPlayerLevel('Alice')).toBe(5);
    expect(restored.draftPlayerLevel('Bob')).toBe(1);
    button('Tout sélectionner').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    button('Sans niveau').dispatchEvent(new MouseEvent('click', { bubbles: true }));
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
    toggleCheckbox(checkbox(root, 'Bob'));
    fixture.detectChanges();
    (root.querySelector('wa-button[aria-label="Supprimer Bob"]') as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    (root.querySelector('wa-dialog wa-button[slot="footer"]:last-child') as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('app-player-level-editor')?.textContent).toContain('0 sélectionné');
    const button = [...root.querySelectorAll('app-player-level-editor wa-button')].find(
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
    const remove = [...root.querySelectorAll('app-player-level-editor wa-button')].find(
      (button) => button.textContent?.trim() === 'Supprimer la sélection',
    ) as HTMLButtonElement;
    expect(remove.disabled).toBe(true);
    toggleCheckbox(checkbox(root, 'Alice'));
    toggleCheckbox(checkbox(root, 'Bob'));
    fixture.detectChanges();
    expect(remove.disabled).toBe(false);
    remove.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(creation.draftPlayers).toEqual(['Alice', 'Bob', 'Lou']);
    expect(remove.disabled).toBe(false);
    expect(root.querySelector('wa-dialog')?.textContent).toContain('2 joueurs sélectionnés');
    (root.querySelector('wa-dialog wa-button[slot="footer"]') as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(creation.draftPlayers).toEqual(['Alice', 'Bob', 'Lou']);
    remove.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    (root.querySelector('wa-dialog wa-button[slot="footer"]:last-child') as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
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
  });

  it('removes a tournament participant only after modal confirmation', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    const store = TestBed.inject(TournamentStore);
    creation.newName = 'Tournoi';
    creation.updateDraftRoster('Alice\nBob');
    creation.createTournament();
    store.setPlayerLevel('Alice', 5);
    const fixture = TestBed.createComponent(ParticipantEditorComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    (root.querySelector('wa-button[aria-label="Supprimer Alice"]') as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(store.levelPlayerRows.map((player) => player.name)).toEqual(['Alice', 'Bob']);
    (root.querySelector('wa-dialog wa-button[slot="footer"]:last-child') as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(store.levelPlayerRows.map((player) => player.name)).toEqual(['Bob']);
    expect(store.playerLevel('Alice')).toBeNull();
    expect(store.tournament()?.entries.some((entry) => entry.members.includes('Alice'))).toBe(false);
  });

  it('removes a grouped player while keeping the group intact', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    const store = TestBed.inject(TournamentStore);
    creation.newName = 'Double';
    creation.newMode = 'double';
    creation.newDraw = 'manual';
    creation.updateDraftRoster('Alice\nBob');
    creation.createTournament();
    store.groupDraft = ['Alice', 'Bob'];
    store.createGroup();
    const entryId = store.tournament()!.entries[0].id;

    store.removeParticipant('Alice');

    expect(store.tournament()?.entries).toEqual([
      expect.objectContaining({ id: entryId, members: ['Bob'], name: 'Bob' }),
    ]);
    expect(store.levelPlayerRows.map((player) => player.name)).toEqual(['Bob']);
  });

  it('moves a team member to the reserve and back while preserving their level and team name', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    const store = TestBed.inject(TournamentStore);
    creation.newName = 'Équipes';
    creation.newMode = 'team';
    creation.newFormat = 'pools';
    creation.teamSize = 2;
    creation.updateDraftRoster('Alice\nBob\nLou\nSam\nAlex\nCamille\nMorgan\nSacha');
    creation.createTournament();
    const entry = store.tournament()!.entries[0];
    const member = entry.members[0];
    store.setPlayerLevel(member, 4);
    const fixture = TestBed.createComponent(ParticipantEditorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const card = root.querySelector('wa-card.group-card') as HTMLElement;
    expect(card.querySelector('.pool-badge')?.textContent).toContain(`Poule ${entry.pool}`);
    const name = card.querySelector('wa-input') as WaInput;
    name.value = 'Les Volants';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    name.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(store.getEntry(entry.id)?.name).toBe('Les Volants');

    (card.querySelector(`wa-button[aria-label="Retirer ${member} de Les Volants"]`) as HTMLElement)
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('.unassigned-players')?.textContent).toContain(member);
    expect(store.playerLevel(member)).toBe(4);
    expect(store.getEntry(entry.id)?.members).not.toContain(member);

    await fixture.whenStable();
    const select = card.querySelector('wa-select') as WaSelect;
    select.handleDefaultSlotChange();
    await Promise.resolve();
    select.value = selectValue(member);
    select.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(store.assignmentDrafts[entry.id]).toBe(member);
    (card.querySelector('wa-button[variant="brand"]') as HTMLElement)
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(store.getEntry(entry.id)?.members).toContain(member);
    expect(store.tournament()?.unassignedPlayers).not.toContain(member);
    expect(store.playerLevel(member)).toBe(4);
    expect(store.getEntry(entry.id)?.pool).toBe(entry.pool);

    store.startTournament();
    fixture.detectChanges();
    expect(store.tournament()?.status).toBe('running');
    expect(card.querySelector('wa-input')).not.toBeNull();
    expect(card.querySelector('wa-button[aria-label^="Retirer"]')).toBeNull();
    expect(card.textContent).toContain(member);
    store.finishTournament();
    fixture.detectChanges();
    expect(card.querySelector('wa-input')).toBeNull();
    expect(card.textContent).toContain('Les Volants');
  });

  it('keeps full pairs closed to additions and allows empty pairs to be removed', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    const store = TestBed.inject(TournamentStore);
    creation.newName = 'Double';
    creation.newMode = 'double';
    creation.newDraw = 'manual';
    creation.updateDraftRoster('Alice\nBob\nLou');
    creation.createTournament();
    store.groupDraft = ['Alice', 'Bob'];
    store.createGroup();
    const entryId = store.tournament()!.entries[0].id;
    const fixture = TestBed.createComponent(ParticipantEditorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const card = root.querySelector('wa-card.group-card') as HTMLElement;
    expect(card.querySelector('wa-select')).toBeNull();
    (card.querySelector('wa-button[aria-label^="Retirer Alice"]') as HTMLElement)
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(card.querySelector('wa-select')).not.toBeNull();
    (card.querySelector('wa-button[aria-label^="Retirer Bob"]') as HTMLElement)
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(card.textContent).toContain('Aucun joueur affecté');
    (card.querySelector('wa-button[variant="danger"]') as HTMLElement)
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(store.getEntry(entryId)).toBeUndefined();
  });

  it('uses a named trash button to remove a team creation slot', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    const store = TestBed.inject(TournamentStore);
    creation.newName = 'Équipes';
    creation.newMode = 'team';
    creation.newDraw = 'manual';
    creation.updateDraftRoster('Alice\nBob');
    creation.createTournament();
    const fixture = TestBed.createComponent(ParticipantEditorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const button = fixture.nativeElement.querySelector(
      'wa-button[aria-label="Retirer la sélection du joueur 2"]',
    ) as HTMLElement;
    expect(button.querySelector<WaIcon>('wa-icon[name="trash-can"]')?.label)
      .toBe('Retirer la sélection du joueur 2');
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(store.groupDraft).toHaveLength(1);
    expect(store.tournament()?.unassignedPlayers).toEqual(['Alice', 'Bob']);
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
    expect(root.textContent).toContain('Supprimer la sélection');
    toggleCheckbox(checkbox(root, 'Alice'));
    toggleCheckbox(checkbox(root, 'Lou'));
    fixture.detectChanges();
    const button = [...root.querySelectorAll('app-player-level-editor wa-button')].find(
      (item) => item.textContent?.trim() === 'Niveau 4',
    ) as HTMLButtonElement;
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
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
