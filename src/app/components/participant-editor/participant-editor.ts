import { Component, CUSTOM_ELEMENTS_SCHEMA, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TournamentStore } from '../../tournament.store';
import { PlayerLevelEditorComponent } from '../player-level-editor/player-level-editor';
import { SelectValuePipe, WaSelectValueAccessor } from '../../webawesome-form-controls';
import '@awesome.me/webawesome/dist/components/card/card.js';

@Component({
  selector: 'app-participant-editor',
  imports: [FormsModule, PlayerLevelEditorComponent, SelectValuePipe, WaSelectValueAccessor],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './participant-editor.html',
  styles: [`.group-card { --spacing: var(--wa-space-s); --wa-form-control-height: calc(3 * var(--wa-font-size-s)); }`],
})
export class ParticipantEditorComponent {
  readonly vm = inject(TournamentStore);
}
