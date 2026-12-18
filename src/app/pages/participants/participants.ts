import { Component, inject } from '@angular/core';
import { TournamentStore } from '../../tournament.store';
import { ParticipantEditorComponent } from '../../components/participant-editor/participant-editor';
import { PoolBoardComponent } from '../../components/pool-board/pool-board';

@Component({
  selector: 'app-participants-page',
  imports: [ParticipantEditorComponent, PoolBoardComponent],
  templateUrl: './participants.html',
})
export class ParticipantsPage {
  readonly vm = inject(TournamentStore);
}
