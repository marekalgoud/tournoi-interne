import { Component, CUSTOM_ELEMENTS_SCHEMA, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TournamentCreationService } from '../../tournament-creation.service';
import { PLAYER_LEVELS } from '../../tournament.model';
import { PlayerLevelEditorComponent } from '../player-level-editor/player-level-editor';
import { SelectValuePipe, WaNumberValueAccessor, WaSelectValueAccessor } from '../../webawesome-form-controls';
import '@awesome.me/webawesome/dist/components/divider/divider.js';

@Component({
  selector: 'app-creation-form',
  imports: [FormsModule, PlayerLevelEditorComponent, SelectValuePipe, WaNumberValueAccessor, WaSelectValueAccessor],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './creation-form.html',
})
export class CreationFormComponent {
  readonly hasTournaments = input(false);
  readonly vm = inject(TournamentCreationService);
  readonly levels = PLAYER_LEVELS;

  goToPlayers(nameInput: HTMLElement): void {
    this.vm.goToPlayers();
    if (this.vm.nameError()) nameInput.focus();
  }

  importPlayers(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.vm.importDraftPlayers(file);
  }

  importPairs(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.vm.importDraftPairs(file);
  }
}
