import { Component, CUSTOM_ELEMENTS_SCHEMA, OnDestroy, inject, signal } from '@angular/core';
import { TournamentStore } from '../../tournament.store';

@Component({ selector: 'app-pool-board', templateUrl: './pool-board.html', schemas: [CUSTOM_ELEMENTS_SCHEMA] })
export class PoolBoardComponent implements OnDestroy {
  readonly vm = inject(TournamentStore);
  readonly poolDragEntryId = signal<string | null>(null);
  readonly poolDragTarget = signal<number | null>(null);
  readonly poolDragPosition = signal({ x: 0, y: 0 });
  poolMoveAnnouncement = '';
  private poolPointer: {
    entryId: string;
    pointerId: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
  } | null = null;
  private poolScrollFrame: number | null = null;
  movePoolBy(entryId: string, offset: number, event: MouseEvent): void {
    const tournament = this.vm.tournament();
    const entry = tournament?.entries.find((item) => item.id === entryId);
    if (!tournament || tournament.status !== 'setup' || tournament.format !== 'pools' || !entry)
      return;
    const pool = entry.pool + offset;
    if (pool < 1 || pool > tournament.poolCount) return;
    this.vm.assignPool(entryId, String(pool));
    this.poolMoveAnnouncement = `Déplacement de ${entry.name} vers la poule ${pool}.`;
    if (event.detail === 0) {
      requestAnimationFrame(() => {
        const buttons = document.querySelectorAll<HTMLElement>('[data-pool-move]');
        const matching = Array.from(buttons).filter(
          (button) => button.dataset['entryId'] === entryId,
        );
        const next = matching.find((button) => Number(button.dataset['poolMove']) === offset);
        (next ?? matching[0])?.focus();
      });
    }
  }

  startPoolDrag(event: PointerEvent, entryId: string): void {
    const tournament = this.vm.tournament();
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      this.poolPointer !== null ||
      !tournament ||
      tournament.status !== 'setup' ||
      tournament.format !== 'pools' ||
      !tournament.entries.some((entry) => entry.id === entryId)
    ) {
      return;
    }
    event.preventDefault();
    const handle = event.currentTarget;
    if (!(handle instanceof HTMLElement)) return;
    handle.setPointerCapture(event.pointerId);
    this.poolPointer = {
      entryId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
    };
  }

  movePoolDrag(event: PointerEvent): void {
    const pointer = this.poolPointer;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (
      !this.poolDragEntryId() &&
      Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) >= 5
    ) {
      this.poolDragEntryId.set(pointer.entryId);
      this.scrollWhilePoolDragging();
    }
    if (this.poolDragEntryId()) this.updatePoolDragTarget();
  }

  endPoolDrag(event: PointerEvent, cancelled = false): void {
    const pointer = this.poolPointer;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    if (!cancelled && this.poolDragEntryId()) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      this.updatePoolDragTarget();
      const tournament = this.vm.tournament();
      const entry = tournament?.entries.find((item) => item.id === pointer.entryId);
      const pool = this.poolDragTarget();
      if (
        tournament?.status === 'setup' &&
        tournament.format === 'pools' &&
        entry &&
        pool !== null &&
        entry.pool !== pool
      ) {
        this.vm.assignPool(entry.id, String(pool));
        this.poolMoveAnnouncement = `Déplacement de ${entry.name} vers la poule ${pool}.`;
      }
    }
    this.poolPointer = null;
    this.poolDragEntryId.set(null);
    this.poolDragTarget.set(null);
    if (this.poolScrollFrame !== null) cancelAnimationFrame(this.poolScrollFrame);
    this.poolScrollFrame = null;
  }

  private updatePoolDragTarget(): void {
    const pointer = this.poolPointer;
    if (!pointer) return;
    this.poolDragPosition.set({ x: pointer.x, y: pointer.y });
    const card = document
      .elementFromPoint(pointer.x, pointer.y)
      ?.closest<HTMLElement>('[data-pool-number]');
    this.poolDragTarget.set(card ? Number(card.dataset['poolNumber']) : null);
  }

  private scrollWhilePoolDragging(): void {
    const pointer = this.poolPointer;
    if (!pointer || !this.poolDragEntryId()) return;
    const edge = 70;
    const direction = pointer.y < edge ? -1 : pointer.y > window.innerHeight - edge ? 1 : 0;
    if (direction) {
      window.scrollBy(0, direction * 12);
      this.updatePoolDragTarget();
    }
    this.poolScrollFrame = requestAnimationFrame(() => this.scrollWhilePoolDragging());
  }

  ngOnDestroy(): void {
    if (this.poolScrollFrame !== null) cancelAnimationFrame(this.poolScrollFrame);
  }
}
