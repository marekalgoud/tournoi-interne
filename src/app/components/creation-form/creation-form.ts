import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TournamentCreationService } from '../../tournament-creation.service';

@Component({
  selector: 'app-creation-form',
  imports: [FormsModule],
  templateUrl: './creation-form.html',
})
export class CreationFormComponent {
  readonly vm = inject(TournamentCreationService);
}
