import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TournamentCreationService } from '../../tournament-creation.service';
import { TournamentStore } from '../../tournament.store';
import { CreationFormComponent } from './creation-form';
import type WaInput from '@awesome.me/webawesome/dist/components/input/input.js';
import type WaSelect from '@awesome.me/webawesome/dist/components/select/select.js';
import type WaRadioGroup from '@awesome.me/webawesome/dist/components/radio-group/radio-group.js';
import type WaIcon from '@awesome.me/webawesome/dist/components/icon/icon.js';
import { selectValue } from '../../webawesome-form-controls';

describe('CreationFormComponent - planned Swiss rounds', () => {
  beforeEach(async () => {
    localStorage.removeItem('badachaz.tournament.v1');
    localStorage.removeItem('badachaz.tournaments.v1');
    localStorage.removeItem('badachaz.roster-draft.v1');
    localStorage.removeItem('badachaz.roster-levels.v1');
    await TestBed.configureTestingModule({
      imports: [CreationFormComponent],
      providers: [provideRouter([])],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  it('shows the missing name below the field and focuses it until a valid name is entered', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    const fixture = TestBed.createComponent(CreationFormComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const name = element.querySelector<WaInput>('wa-input[name="tournamentName"]')!;
    const focus = vi.spyOn(name, 'focus');
    const next = [...element.querySelectorAll('wa-button')]
      .find((button) => button.textContent?.includes('Continuer vers les participants'))!;

    next.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.whenStable();
    expect(creation.creationStep()).toBe('details');
    expect(creation.message()).toBe('');
    expect(name.querySelector('[slot="hint"][role="alert"]')?.textContent).toContain('Donnez un nom au tournoi.');
    expect(focus).toHaveBeenCalledTimes(1);

    name.value = '   ';
    name.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(name.querySelector('[slot="hint"]')).not.toBeNull();
    next.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(focus).toHaveBeenCalledTimes(2);

    name.value = 'Tournoi';
    name.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(name.querySelector('[slot="hint"]')).toBeNull();
    next.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.whenStable();
    expect(creation.creationStep()).toBe('players');
  });

  it('starts with the name and format, and asks about existing pairs only in doubles', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    const fixture = TestBed.createComponent(CreationFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const format = element.querySelector('wa-select[name="format"]') as WaSelect;
    expect(format.querySelectorAll('wa-option[disabled]')).toHaveLength(2);
    expect(element.querySelector('wa-radio-group[name="draw"]')).toBeNull();
    expect(element.querySelector('#newPlayerName')).toBeNull();

    const mode = element.querySelector('wa-select[name="mode"]') as WaSelect;
    mode.value = 'vdouble';
    mode.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    const draw = element.querySelector('wa-radio-group[name="draw"]') as WaRadioGroup;
    expect(draw).not.toBeNull();
    draw.value = 'manual';
    draw.dispatchEvent(new Event('input'));
    const name = element.querySelector('wa-input[name="tournamentName"]') as WaInput;
    name.value = 'Tournoi';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    const next = [...element.querySelectorAll('wa-button')]
      .find((button) => button.textContent?.includes('Continuer vers les participants'))!;
    next.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(creation.newDraw).toBe('manual');
    expect(creation.creationStep()).toBe('players');
    expect(element.querySelector('#newPlayerName')).not.toBeNull();
    expect(element.textContent).toContain('Paires existantes');
    expect(element.textContent).toContain('Importer des paires (CSV)');
  });

  it('opens the CSV picker and imports players immediately with progress feedback', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.goToPlayers();
    const fixture = TestBed.createComponent(CreationFormComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const input = element.querySelector<HTMLInputElement>('input[accept=".csv,text/csv"]')!;
    const button = [...element.querySelectorAll('wa-button')]
      .find((item) => item.textContent?.includes('Choisir un fichier CSV'))!;
    const open = vi.spyOn(input, 'click').mockImplementation(() => {});
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(open).toHaveBeenCalledOnce();

    let finish!: (contents: string) => void;
    const file = new File([], 'joueurs.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'text', { value: () => new Promise<string>((resolve) => (finish = resolve)) });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(input.disabled).toBe(true);
    expect(button.disabled).toBe(true);
    expect(element.textContent).toContain('Import en cours.');

    finish('nom;niveau\nAlice;4\nBob;');
    await vi.waitFor(() => expect(creation.importingPlayers()).toBe(false));
    await fixture.whenStable();
    expect(creation.draftPlayerRows).toEqual([
      { name: 'Alice', level: 4 },
      { name: 'Bob', level: null },
    ]);
    expect(element.textContent).toContain('2 joueurs ajoutés');
    expect(input.disabled).toBe(false);
    expect(button.disabled).toBe(false);
  });

  it('lets the organizer restore a second player slot after changing from teams to doubles', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.newMode = 'team';
    creation.newDraw = 'manual';
    creation.goToPlayers();
    creation.removeGroupPlayerSlot(1);
    creation.creationStep.set('details');
    creation.newMode = 'double';
    creation.goToPlayers();

    const fixture = TestBed.createComponent(CreationFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const addSlot = [...element.querySelectorAll('wa-button')]
      .find((button) => button.textContent?.includes('Autre joueur'))!;
    addSlot.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(creation.groupPlayers).toHaveLength(2);
    expect([...element.querySelectorAll('wa-select')].some((select) => (select as WaSelect).label === 'Joueur 2')).toBe(true);
  });

  it('uses named trash buttons to remove a draft team and a player slot', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.newMode = 'team';
    creation.newDraw = 'manual';
    creation.goToPlayers();
    creation.updateDraftRoster('Alice\nBob');
    creation.groupName = 'Volants';
    creation.groupPlayers = ['Alice', ''];
    creation.addDraftTeam();
    const fixture = TestBed.createComponent(CreationFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const teamButton = element.querySelector('wa-button[aria-label="Retirer Volants"]')!;
    const slotButton = element.querySelector('wa-button[aria-label="Retirer le joueur 2"]')!;
    expect(teamButton.querySelector<WaIcon>('wa-icon[name="trash-can"]')?.label).toBe('Retirer Volants');
    expect(slotButton.querySelector<WaIcon>('wa-icon[name="trash-can"]')?.label).toBe('Retirer le joueur 2');

    slotButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(creation.groupPlayers).toHaveLength(1);
    teamButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(creation.draftGroups).toEqual([]);
    expect(creation.draftPlayers).toEqual(['Alice', 'Bob']);
  });

  it('shows fixed doubles and timed scoring for the salad format', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    const fixture = TestBed.createComponent(CreationFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const format = element.querySelector('wa-select[name="format"]') as WaSelect;
    format.value = 'vsalad';
    format.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element.querySelector('wa-select[name="mode"]')).toBeNull();
    expect(element.textContent).toContain('Double au temps');
    creation.newName = 'Salade';
    creation.newRoster = 'Alice\nBob\nCamille\nLou';
    creation.goToTournamentConfiguration();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element.querySelector('wa-select[name="scoring"]')).toBeNull();
    expect(element.querySelector('wa-input[name="timedMinutes"]')).not.toBeNull();
  });

  it('preserves numeric levels and player names with spaces in selections', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.newMode = 'double';
    creation.newDraw = 'manual';
    creation.goToPlayers();
    creation.updateDraftRoster('Anne Marie\nJean Luc');
    const fixture = TestBed.createComponent(CreationFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    const level = element.querySelector('wa-select[name="newPlayerLevel"]') as WaSelect;
    level.handleDefaultSlotChange();
    await Promise.resolve();
    level.value = selectValue(4);
    level.dispatchEvent(new Event('input'));
    expect(creation.newPlayerLevel).toBe(4);
    level.value = selectValue(null);
    level.dispatchEvent(new Event('input'));
    expect(creation.newPlayerLevel).toBeNull();

    const player = [...element.querySelectorAll('wa-select')]
      .find((select) => (select as WaSelect).label === 'Joueur 1') as WaSelect;
    player.handleDefaultSlotChange();
    await Promise.resolve();
    player.value = selectValue('Anne Marie');
    player.dispatchEvent(new Event('input'));
    expect(creation.groupPlayers[0]).toBe('Anne Marie');
    player.value = selectValue('');
    player.dispatchEvent(new Event('input'));
    expect(creation.groupPlayers[0]).toBe('');
  });

  it('lets the organizer clear and type a round count, then saves that count', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    creation.goToTournamentConfiguration();
    const fixture = TestBed.createComponent(CreationFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector(
      'wa-input[name="plannedRounds"]',
    ) as WaInput;
    expect(input.value).toBe('3');

    input.value = '';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('');

    input.value = '1';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    input.value = '12';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('12');
    expect(creation.draftEstimatedMatchCount).toBe(48);
    expect(creation.draftEstimatedDurationMinutes).toBe(240);
    creation.createTournament();
    expect(TestBed.inject(TournamentStore).tournament()?.plannedRounds).toBe(12);
  });

  it('restores the suggested or bounded value after leaving the field', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha\nNoa\nLou\nEli\nCharlie';
    creation.goToTournamentConfiguration();
    const fixture = TestBed.createComponent(CreationFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector(
      'wa-input[name="plannedRounds"]',
    ) as WaInput;

    input.value = '';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('3');

    creation.newRoster += '\nAlex';
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('4');

    input.value = '0';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('0');
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('4');

    input.value = '35';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('35');
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('30');
    expect(creation.draftRoundCount).toBe(30);
  });
});
