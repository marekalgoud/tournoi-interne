import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TournamentStore } from '../../tournament.store';
import { MatchCardComponent } from '../../components/match-card/match-card';

@Component({
  selector: 'app-matches-page',
  imports: [RouterLink, MatchCardComponent],
  templateUrl: './matches.html',
})
export class MatchesPage {
  readonly vm = inject(TournamentStore);
}
