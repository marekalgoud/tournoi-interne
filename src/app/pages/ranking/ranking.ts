import { Component, CUSTOM_ELEMENTS_SCHEMA, inject } from '@angular/core';
import { TournamentStore } from '../../tournament.store';
import { Standing } from '../../tournament.model';

@Component({
  selector: 'app-ranking-page',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './ranking.html',
})
export class RankingPage {
  readonly vm = inject(TournamentStore);

  saladRank(rows: Standing[], row: Standing): number {
    const points = row.wins * 3 + row.draws;
    return rows.findIndex((other) => other.wins * 3 + other.draws === points) + 1;
  }
}
