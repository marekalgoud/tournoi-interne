import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MatchesPage } from './pages/matches/matches';
import { Match, Tournament } from './tournament.model';
import { TournamentStore } from './tournament.store';

describe('Match display order', () => {
  beforeEach(() => {
    localStorage.removeItem('badachaz.tournament.v1');
    localStorage.removeItem('badachaz.tournaments.v1');
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  function match(a: string, b: string, round = 1): Match {
    return {
      id: `${a}${b}${round}`,
      a,
      b,
      round,
      pool: 1,
      status: 'waiting',
      sets: [{ a: null, b: null }],
    };
  }

  function tournament(matches: Match[], format: Tournament['format'] = 'pools'): Tournament {
    return {
      id: 'test',
      name: 'Test',
      courts: 2,
      mode: 'simple',
      format,
      scoring: 'one-set',
      matchDurationMinutes: 8,
      plannedRounds: 3,
      poolCount: 1,
      teamEvents: [],
      entries: ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({
        id: name,
        name,
        members: [name],
        pool: 1,
      })),
      unassignedPlayers: [],
      matches,
      round: format === 'swiss' ? 2 : 1,
      byeIds: [],
      status: 'running',
    };
  }

  it('projects non-conflicting waves and keeps the next launch in display order', () => {
    const store = TestBed.inject(TournamentStore);
    const matches = [
      match('A', 'B'),
      match('A', 'C'),
      match('A', 'D'),
      match('B', 'C'),
      match('B', 'D'),
      match('C', 'D'),
    ];
    store.tournament.set(tournament(matches));
    expect(store.activeMatches.map((item) => item.id)).toEqual([
      'AB1',
      'CD1',
      'AC1',
      'BD1',
      'AD1',
      'BC1',
    ]);
    expect(store.tournament()!.matches.map((item) => item.id)).toEqual(
      matches.map((item) => item.id),
    );
    expect(store.availableMatch?.id).toBe('AB1');
    store.startNextMatch();
    expect(store.availableMatch?.id).toBe('CD1');
    expect(store.activeMatches.slice(0, 2).map((item) => item.id)).toEqual(['AB1', 'CD1']);
    store.startNextMatch();
    expect(store.availableMatch).toBeUndefined();
    store.updateScore('AB1', 0, 'a', '21');
    store.updateScore('AB1', 0, 'b', '10');
    store.finishMatch('AB1');
    expect(store.activeMatches[0].id).toBe('CD1');
    expect(store.availableMatch).toBeUndefined();
    store.updateScore('CD1', 0, 'a', '21');
    store.updateScore('CD1', 0, 'b', '10');
    store.finishMatch('CD1');
    expect(store.activeMatches[0].id).toBe('AC1');
    expect(store.availableMatch?.id).toBe('AC1');
  });

  it('recomputes when a court frees up and ignores previous Swiss rounds', () => {
    const store = TestBed.inject(TournamentStore);
    const old = { ...match('A', 'B'), status: 'done' as const };
    const first = { ...match('A', 'B', 2), status: 'playing' as const, court: 1 };
    const second = { ...match('C', 'D', 2), status: 'playing' as const, court: 2 };
    store.tournament.set(
      tournament([old, first, second, match('A', 'C', 2), match('E', 'F', 2)], 'swiss'),
    );
    expect(store.activeMatches.map((item) => item.id)).toEqual(['AB2', 'CD2', 'AC2', 'EF2']);
    store.updateScore('AB2', 0, 'a', '21');
    store.updateScore('AB2', 0, 'b', '10');
    store.finishMatch('AB2');
    expect(store.activeMatches.map((item) => item.id)).toEqual(['CD2', 'EF2', 'AC2']);
    expect(store.availableMatch?.id).toBe('EF2');
  });

  it('displays the next startable match before conflicting matches', () => {
    const store = TestBed.inject(TournamentStore);
    store.tournament.set(tournament([match('A', 'B'), match('A', 'C'), match('C', 'D')]));
    const fixture = TestBed.createComponent(MatchesPage);
    fixture.detectChanges();
    const cards = () => [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('app-match-card'),
    ];
    const names = (card: Element) =>
      [...card.querySelectorAll('.side-name')].map((element) => element.textContent?.trim());
    expect(cards().map(names)).toEqual([
      ['A', 'B'],
      ['C', 'D'],
      ['A', 'C'],
    ]);
    (cards()[0].querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(cards()[0].querySelector('.court-chip')?.textContent).toContain('Terrain 1');
    expect((cards()[1].querySelector('button') as HTMLButtonElement).disabled).toBe(false);
    expect((cards()[2].querySelector('button') as HTMLButtonElement).disabled).toBe(true);
  });
});
