import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TournamentStore } from '../../tournament.store';

@Component({
  selector: 'app-participant-editor',
  imports: [FormsModule],
  templateUrl: './participant-editor.html',
})
export class ParticipantEditorComponent {
  readonly vm = inject(TournamentStore);
}
