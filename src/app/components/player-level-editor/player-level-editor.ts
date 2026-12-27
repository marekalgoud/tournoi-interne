import { Component, CUSTOM_ELEMENTS_SCHEMA, OnChanges, computed, input, output, signal } from '@angular/core';
import { PLAYER_LEVELS, PlayerLevel } from '../../tournament.model';
import '../../webawesome-form-controls';
import '@awesome.me/webawesome/dist/components/dialog/dialog.js';
import type WaCheckbox from '@awesome.me/webawesome/dist/components/checkbox/checkbox.js';

export interface PlayerLevelRow {
  name: string;
  level: PlayerLevel | null;
}

@Component({
  selector: 'app-player-level-editor',
  templateUrl: './player-level-editor.html',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class PlayerLevelEditorComponent implements OnChanges {
  readonly players = input.required<readonly PlayerLevelRow[]>();
  readonly allowRemoval = input(false);
  readonly assignLevels = output<{ names: string[]; level: PlayerLevel | null }>();
  readonly removePlayer = output<string>();
  readonly removePlayers = output<string[]>();
  readonly levels = PLAYER_LEVELS;
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly selectedCount = computed(() => this.selected().size);
  readonly pendingRemoval = signal<string[] | null>(null);

  ngOnChanges(): void {
    const names = new Set(this.players().map((player) => player.name));
    const selected = this.selected();
    const remaining = [...selected].filter((name) => names.has(name));
    if (remaining.length !== selected.size) this.selected.set(new Set(remaining));
  }

  togglePlayer(name: string, checked: boolean): void {
    const selected = new Set(this.selected());
    if (checked) selected.add(name);
    else selected.delete(name);
    this.selected.set(selected);
  }

  togglePlayerFromEvent(name: string, event: Event): void {
    this.togglePlayer(name, (event.target as WaCheckbox).checked);
  }

  toggleAll(): void {
    this.selected.set(
      this.selectedCount() === this.players().length
        ? new Set()
        : new Set(this.players().map((player) => player.name)),
    );
  }

  countLevel(level: PlayerLevel): number {
    return this.players().filter((player) => player.level === level).length;
  }

  assign(level: PlayerLevel | null): void {
    const names = this.players()
      .filter((player) => this.selected().has(player.name))
      .map((player) => player.name);
    if (!names.length) return;
    this.assignLevels.emit({ names, level });
    this.selected.set(new Set());
  }

  removeSelected(): void {
    const names = this.players()
      .filter((player) => this.selected().has(player.name))
      .map((player) => player.name);
    this.requestRemoval(names);
  }

  requestRemoval(names: string[]): void {
    if (names.length) this.pendingRemoval.set(names);
  }

  cancelRemoval(): void {
    this.pendingRemoval.set(null);
  }

  confirmRemoval(): void {
    const names = this.pendingRemoval();
    if (!names?.length) return;
    if (names.length === 1) this.removePlayer.emit(names[0]);
    else this.removePlayers.emit(names);
    this.selected.set(new Set());
    this.pendingRemoval.set(null);
  }
}
