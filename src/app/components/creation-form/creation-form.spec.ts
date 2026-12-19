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
