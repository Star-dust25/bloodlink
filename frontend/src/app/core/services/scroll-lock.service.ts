import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ScrollLockService {
  private readonly doc = inject(DOCUMENT);
  private lockCount = 0;

  lock(): void {
    if (this.lockCount === 0) {
      const root = this.doc.documentElement;
      const body = this.doc.body;
      const win = this.doc.defaultView;

      if (root && win) {
        const scrollbarWidth = Math.max(0, win.innerWidth - root.clientWidth);
        if (scrollbarWidth > 0) {
          root.style.setProperty('--scrollbar-comp', `${scrollbarWidth}px`);
        }
      }

      root?.classList.add('modal-scroll-locked');
      body?.classList.add('modal-scroll-locked');
    }

    this.lockCount++;
  }

  unlock(): void {
    if (this.lockCount === 0) {
      return;
    }

    this.lockCount--;

    if (this.lockCount === 0) {
      const root = this.doc.documentElement;
      const body = this.doc.body;

      root?.classList.remove('modal-scroll-locked');
      body?.classList.remove('modal-scroll-locked');
      root?.style.removeProperty('--scrollbar-comp');
    }
  }
}
