import { Component, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TournamentCreationService } from '../../tournament-creation.service';
import { PlayerLevelEditorComponent } from '../player-level-editor/player-level-editor';

@Component({
  selector: 'app-creation-form',
  imports: [FormsModule, PlayerLevelEditorComponent],
  templateUrl: './creation-form.html',
})
export class CreationFormComponent {
  readonly hasTournaments = input(false);
  readonly vm = inject(TournamentCreationService);
}
