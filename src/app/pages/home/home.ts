import { Component, inject } from '@angular/core';
import { TournamentStore } from '../../tournament.store';
import { TournamentCreationService } from '../../tournament-creation.service';
import { CreationFormComponent } from '../../components/creation-form/creation-form';

@Component({
  selector: 'app-home-page',
  imports: [CreationFormComponent],
  templateUrl: './home.html',
})
export class HomePage {
  readonly vm = inject(TournamentStore);
  readonly creation = inject(TournamentCreationService);
}
