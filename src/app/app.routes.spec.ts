import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { HomePage } from './pages/home/home';
import { TournamentLayout } from './pages/tournament/tournament';
import { TournamentCreationService } from './tournament-creation.service';
import { TournamentStore } from './tournament.store';

describe('Tournament routes', () => {
  beforeEach(() => {
    localStorage.removeItem('badachaz.tournament.v1');
    localStorage.removeItem('badachaz.tournaments.v1');
    localStorage.removeItem('badachaz.roster-draft.v1');
    localStorage.removeItem('badachaz.roster-levels.v1');
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
  });

  it('redirects a tournament deep link to the home page when no tournament exists', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/tournoi/classement', HomePage);
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('returns home, resumes the previous page, and confirms deletion', async () => {
    const harness = await RouterTestingHarness.create('/');
    const store = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi du club';
    creation.newRoster = 'Alice\nCamille\nMorgan\nSacha';
    creation.createTournament();
    await harness.navigateByUrl('/tournoi/participants', TournamentLayout);
    await harness.navigateByUrl('/tournoi/classement', TournamentLayout);
    TestBed.tick();
    expect(localStorage.getItem('badachaz.tournaments.v1')).toContain('Tournoi du club');

    creation.goHome();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/');
    expect(harness.routeNativeElement?.textContent).toContain('Tournoi du club');
    store.resumeTournament();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/tournoi/classement');

    creation.goHome();
    await harness.fixture.whenStable();
    const confirm = vi
      .spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    try {
      store.deleteTournament(store.tournament()!.id);
      expect(store.tournament()?.name).toBe('Tournoi du club');
      store.deleteTournament(store.tournament()!.id);
      await harness.fixture.whenStable();
      expect(store.tournament()).toBeNull();
      expect(JSON.parse(localStorage.getItem('badachaz.tournaments.v1')!).tournaments).toEqual([]);
      expect(harness.routeNativeElement?.textContent).not.toContain('Tournoi du club');
    } finally {
      confirm.mockRestore();
    }
  });
});
