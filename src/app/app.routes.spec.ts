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
    const root = harness.routeNativeElement!;
    const deleteButton = root.querySelector('wa-button[aria-label="Supprimer le tournoi Tournoi du club"]')!;
    const dialog = root.querySelector('wa-dialog')!;
    deleteButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await harness.fixture.whenStable();
    expect(dialog.open).toBe(true);
    expect(dialog.textContent).toContain('Tournoi du club');
    expect(dialog.textContent).toContain('Exportez-le');
    expect(store.tournament()?.name).toBe('Tournoi du club');

    dialog.querySelector('wa-button[variant="neutral"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    harness.fixture.detectChanges();
    await harness.fixture.whenStable();
    await vi.waitFor(() => expect(dialog.open).toBe(false));
    expect(store.tournament()?.name).toBe('Tournoi du club');

    deleteButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await harness.fixture.whenStable();
    dialog.dispatchEvent(new CustomEvent('wa-hide', { bubbles: true }));
    harness.fixture.detectChanges();
    await harness.fixture.whenStable();
    await vi.waitFor(() => expect(dialog.open).toBe(false));
    expect(store.tournament()?.name).toBe('Tournoi du club');

    deleteButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await harness.fixture.whenStable();
    dialog.querySelector('wa-button[variant="danger"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await harness.fixture.whenStable();
    expect(store.tournament()).toBeNull();
    expect(JSON.parse(localStorage.getItem('badachaz.tournaments.v1')!).tournaments).toEqual([]);
    expect(root.textContent).not.toContain('Tournoi du club');
  });

  it('offers tournament export on the home page but not in the tournament layout', async () => {
    const harness = await RouterTestingHarness.create('/');
    const store = TestBed.inject(TournamentStore);
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Tournoi du club';
    creation.newRoster = 'Alice\nBob';
    creation.createTournament();
    const exportTournament = vi.spyOn(store, 'exportTournament').mockImplementation(() => {});
    await harness.navigateByUrl('/tournoi/participants', TournamentLayout);
    expect(harness.routeNativeElement!.textContent).not.toContain('Exporter le tournoi');
    await harness.navigateByUrl('/', HomePage);
    const button = harness.routeNativeElement!.querySelector(
      'wa-button[aria-label="Exporter le tournoi Tournoi du club"]',
    );
    expect(button).not.toBeNull();
    button!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(exportTournament).toHaveBeenCalledWith(store.tournament()!.id);
  });
});
