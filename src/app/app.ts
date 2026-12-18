import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TournamentStore } from './tournament.store';
import { TournamentCreationService } from './tournament-creation.service';
import { version } from '../../package.json';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
})
export class App {
  readonly vm = inject(TournamentStore);
  readonly creation = inject(TournamentCreationService);
  readonly version = version;
}
