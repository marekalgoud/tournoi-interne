import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TournamentStore } from '../../tournament.store';

@Component({
  selector: 'app-tournament-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './tournament.html',
})
export class TournamentLayout {
  readonly vm = inject(TournamentStore);
}
