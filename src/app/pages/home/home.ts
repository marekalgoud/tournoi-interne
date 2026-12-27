import { Component, CUSTOM_ELEMENTS_SCHEMA, inject, signal } from '@angular/core';
import { TournamentStore } from '../../tournament.store';
import { CreationFormComponent } from '../../components/creation-form/creation-form';
import '@awesome.me/webawesome/dist/components/dialog/dialog.js';

@Component({
  selector: 'app-home-page',
  imports: [CreationFormComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './home.html',
})
export class HomePage {
  readonly vm = inject(TournamentStore);
  readonly pendingDeletion = signal<{ id: string; name: string } | null>(null);

  confirmDeletion(): void {
    const tournament = this.pendingDeletion();
    if (!tournament) return;
    this.pendingDeletion.set(null);
    this.vm.deleteTournament(tournament.id);
  }
}
