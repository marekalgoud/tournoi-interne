import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MatchCardComponent } from './components/match-card/match-card';
import { RankingPage } from './pages/ranking/ranking';
import { TournamentCreationService } from './tournament-creation.service';
import { TournamentRepository } from './tournament.repository';
import { TournamentStore } from './tournament.store';

describe('Tournoi salade', () => {
  beforeEach(() => {
    localStorage.removeItem('badachaz.tournament.v1');
    localStorage.removeItem('badachaz.tournaments.v1');
    localStorage.removeItem('badachaz.roster-draft.v1');
    localStorage.removeItem('badachaz.roster-levels.v1');
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  function prepare(names = 'Alice\nBob\nCamille\nLou\nMorgan'): TournamentStore {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Salade';
    creation.newFormat = 'salad';
    creation.newMode = 'team';
    creation.newDraw = 'manual';
    creation.newScoring = 'sets';
    creation.newRoster = names;
    creation.newPlannedRounds = 3;
    expect(creation.draftEstimatedMatchCount).toBe(Math.floor(creation.draftPlayerCount / 4) * 3);
    creation.goToTournamentConfiguration();
    expect(creation.creationStep()).toBe('configuration');
    creation.createTournament();
    const store = TestBed.inject(TournamentStore);
    expect(store.tournament()?.mode).toBe('double');
    expect(store.tournament()?.scoring).toBe('time');
    expect(store.tournament()?.entries).toHaveLength(names.split('\n').length);
    return store;
  }

  it('requires at least four players', () => {
    const creation = TestBed.inject(TournamentCreationService);
    creation.newName = 'Salade';
    creation.newFormat = 'salad';
    creation.newRoster = 'Alice\nBob\nLou';
    creation.goToTournamentConfiguration();
    expect(creation.message()).toContain('quatre');
    creation.createTournament();
    expect(TestBed.inject(TournamentStore).tournament()).toBeNull();
  });

  it('awards individual points for wins, draws and losses, preserving ex aequo', () => {
    const store = prepare('Alice\nBob\nCamille\nLou');
    store.startTournament();
    const first = store.currentRoundMatches[0];
    store.startMatch(first.id);
    store.updateScore(first.id, 0, 'a', '10');
    store.updateScore(first.id, 0, 'b', '6');
    store.finishMatch(first.id);
    let rows = store.standingsByPool[0].rows;
    expect(rows.filter((row) => [first.a, first.partnerA].includes(row.entry.id)).every((row) => row.wins === 1)).toBe(true);
    expect(rows.filter((row) => [first.b, first.partnerB].includes(row.entry.id)).every((row) => row.losses === 1)).toBe(true);

    store.generateNextRound();
    const second = store.currentRoundMatches[0];
    store.startMatch(second.id);
    store.updateScore(second.id, 0, 'a', '8');
    store.updateScore(second.id, 0, 'b', '8');
    expect(store.canShowDecidingPoint(second)).toBe(false);
    store.finishMatch(second.id);
    expect(store.currentRoundComplete).toBe(true);
    rows = store.standingsByPool[0].rows;
    expect(rows.every((row) => row.played === 2 && row.draws === 1)).toBe(true);
    expect(rows.map((row) => row.wins * 3 + row.draws)).toEqual([4, 4, 1, 1]);
    const ranking = TestBed.createComponent(RankingPage).componentInstance;
    expect(rows.map((row) => ranking.saladRank(rows, row))).toEqual([1, 1, 3, 3]);
  });

  it('rotates rests fairly and keeps all four player references through validation', () => {
    const store = prepare();
    store.startTournament();
    const rests: string[] = [];
    for (let round = 1; round <= 5; round++) {
      const current = store.tournament()!;
      const match = store.currentRoundMatches[0];
      expect(new Set([match.a, match.partnerA, match.b, match.partnerB]).size).toBe(4);
      expect(store.restingPlayers).toHaveLength(1);
      rests.push(store.restingPlayers[0].id);
      expect(TestBed.inject(TournamentRepository).validate(JSON.parse(JSON.stringify(current)))).toEqual(current);
      store.startMatch(match.id);
      store.updateScore(match.id, 0, 'a', '0');
      store.updateScore(match.id, 0, 'b', '0');
      store.finishMatch(match.id);
      if (round < 5) store.generateNextRound();
    }
    expect(new Set(rests).size).toBe(5);
    expect(store.standingsByPool[0].rows.every((row) => row.byes === 1 && row.draws === 4)).toBe(true);
  });

  it('enables validating a drawn match in the match card', async () => {
    const store = prepare('Alice\nBob\nCamille\nLou');
    store.startTournament();
    const match = store.currentRoundMatches[0];
    store.startMatch(match.id);
    store.updateScore(match.id, 0, 'a', '5');
    store.updateScore(match.id, 0, 'b', '5');
    const fixture = TestBed.createComponent(MatchCardComponent);
    fixture.componentRef.setInput('match', store.currentRoundMatches[0]);
    fixture.componentRef.setInput('tournament', store.tournament());
    fixture.detectChanges();
    await fixture.whenStable();
    const button = fixture.nativeElement.querySelector('.finish-match-button') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    button.click();
    expect(store.currentRoundComplete).toBe(true);
  });

  it('does not start two matches involving the same player', () => {
    const store = prepare('A\nB\nC\nD\nE\nF\nG\nH');
    store.startTournament();
    const current = store.tournament()!;
    const [first, second] = current.matches;
    store.tournament.set({
      ...current,
      matches: [first, { ...second, partnerB: first.partnerA }],
    });
    store.startMatch(first.id);
    store.startMatch(second.id);
    expect(store.tournament()!.matches.find((match) => match.id === second.id)?.status).toBe('waiting');
  });
});
