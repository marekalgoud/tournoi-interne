import { Component, inject } from '@angular/core';
import { TournamentStore } from '../../tournament.store';

@Component({
  selector: 'app-ranking-page',
  templateUrl: './ranking.html',
})
export class RankingPage {
  readonly vm = inject(TournamentStore);
}
