import { Component, CUSTOM_ELEMENTS_SCHEMA, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TournamentStore } from './tournament.store';
import { TournamentCreationService } from './tournament-creation.service';
import { version } from '../../package.json';
import '@awesome.me/webawesome/dist/components/button/button.js';
import '@awesome.me/webawesome/dist/components/icon/icon.js';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './app.html',
})
export class App {
  readonly vm = inject(TournamentStore);
  readonly creation = inject(TournamentCreationService);
  readonly version = version;
}
