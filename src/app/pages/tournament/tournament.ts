import { Component, CUSTOM_ELEMENTS_SCHEMA, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TournamentStore } from '../../tournament.store';
import '@awesome.me/webawesome/dist/components/badge/badge.js';

@Component({
  selector: 'app-tournament-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './tournament.html',
})
export class TournamentLayout {
  readonly vm = inject(TournamentStore);
}
