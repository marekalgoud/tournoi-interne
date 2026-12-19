import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TournamentStore } from '../../tournament.store';
import { PlayerLevelEditorComponent } from '../player-level-editor/player-level-editor';

@Component({
  selector: 'app-participant-editor',
  imports: [FormsModule, PlayerLevelEditorComponent],
  templateUrl: './participant-editor.html',
})
export class ParticipantEditorComponent {
  readonly vm = inject(TournamentStore);
}
