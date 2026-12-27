import { Component, CUSTOM_ELEMENTS_SCHEMA, inject, input } from '@angular/core';
import { Match, Tournament } from '../../tournament.model';
import { TournamentStore } from '../../tournament.store';
import '../../webawesome-form-controls';

@Component({ selector: 'app-match-card', templateUrl: './match-card.html', schemas: [CUSTOM_ELEMENTS_SCHEMA] })
export class MatchCardComponent {
  readonly vm = inject(TournamentStore);
  readonly match = input.required<Match>();
  readonly tournament = input.required<Tournament>();
}
