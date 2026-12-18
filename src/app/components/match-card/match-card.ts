import { Component, inject, input } from '@angular/core';
import { Match, Tournament } from '../../tournament.model';
import { TournamentStore } from '../../tournament.store';

@Component({ selector: 'app-match-card', templateUrl: './match-card.html' })
export class MatchCardComponent {
  readonly vm = inject(TournamentStore);
  readonly match = input.required<Match>();
  readonly tournament = input.required<Tournament>();
}
