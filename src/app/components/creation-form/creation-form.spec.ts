import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TournamentCreationService } from '../../tournament-creation.service';
import { TournamentStore } from '../../tournament.store';
import { CreationFormComponent } from './creation-form';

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

  it('starts with the name and format, and asks about existing pairs only in doubles', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    const fixture = TestBed.createComponent(CreationFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const format = element.querySelector('select[name="format"]') as HTMLSelectElement;
    expect([...format.options].filter((option) => option.disabled)).toHaveLength(2);
    expect(element.querySelector('input[name="draw"]')).toBeNull();
    expect(element.querySelector('#newPlayerName')).toBeNull();

    const mode = element.querySelector('select[name="mode"]') as HTMLSelectElement;
    mode.value = 'double';
    mode.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    const manual = element.querySelector('input[name="draw"][value="manual"]') as HTMLInputElement;
    expect(manual).not.toBeNull();
    manual.click();
    const name = element.querySelector('input[name="tournamentName"]') as HTMLInputElement;
    name.value = 'Tournoi';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    const next = [...element.querySelectorAll('button')]
      .find((button) => button.textContent?.includes('Continuer vers les participants'))!;
    next.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(creation.newDraw).toBe('manual');
    expect(creation.creationStep()).toBe('players');
    expect(element.querySelector('#newPlayerName')).not.toBeNull();
    expect(element.textContent).toContain('Paires existantes');
    expect(element.textContent).toContain('Importer des paires (CSV)');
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
    const addSlot = [...element.querySelectorAll('button')]
      .find((button) => button.textContent?.includes('Autre joueur'))!;
    addSlot.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(creation.groupPlayers).toHaveLength(2);
    expect(element.textContent).toContain('Joueur 2');
  });

  it('shows fixed doubles and timed scoring for the salad format', async () => {
    const creation = TestBed.inject(TournamentCreationService);
    const fixture = TestBed.createComponent(CreationFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const format = element.querySelector('select[name="format"]') as HTMLSelectElement;
    format.value = 'salad';
    format.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element.querySelector('select[name="mode"]')).toBeNull();
    expect(element.textContent).toContain('Double au temps');
    creation.newName = 'Salade';
    creation.newRoster = 'Alice\nBob\nCamille\nLou';
    creation.goToTournamentConfiguration();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element.querySelector('select[name="scoring"]')).toBeNull();
    expect(element.querySelector('input[name="timedMinutes"]')).not.toBeNull();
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
      'input[name="plannedRounds"]',
    ) as HTMLInputElement;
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
      'input[name="plannedRounds"]',
    ) as HTMLInputElement;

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
