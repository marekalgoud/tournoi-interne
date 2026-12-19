import { Component, OnChanges, computed, input, output, signal } from '@angular/core';
import { PLAYER_LEVELS, PlayerLevel } from '../../tournament.model';

export interface PlayerLevelRow {
  name: string;
  level: PlayerLevel | null;
}

@Component({
  selector: 'app-player-level-editor',
  templateUrl: './player-level-editor.html',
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
    if (!names.length || !confirm(`Supprimer ${names.length} joueur(s) de la liste ?`)) return;
    this.removePlayers.emit(names);
    this.selected.set(new Set());
  }
}
