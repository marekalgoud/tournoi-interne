import { Component, CUSTOM_ELEMENTS_SCHEMA, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TournamentStore } from '../../tournament.store';
import { ParticipantEditorComponent } from '../../components/participant-editor/participant-editor';
import { PoolBoardComponent } from '../../components/pool-board/pool-board';
import type { WaTabShowEvent } from '@awesome.me/webawesome/dist/events/tab-show.js';
import '@awesome.me/webawesome/dist/components/tab-group/tab-group.js';

@Component({
  selector: 'app-participants-page',
  imports: [NgTemplateOutlet, ParticipantEditorComponent, PoolBoardComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './participants.html',
})
export class ParticipantsPage {
  readonly vm = inject(TournamentStore);

  onTabShow(event: Event): void {
    const name = (event as WaTabShowEvent).detail.name;
    if (name === 'players' || name === 'pools') this.vm.participantTab.set(name);
  }
}
