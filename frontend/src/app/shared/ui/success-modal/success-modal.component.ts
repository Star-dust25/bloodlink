import { ChangeDetectionStrategy, Component, effect, inject, input, output } from '@angular/core';
import { ScrollLockService } from '../../../core/services/scroll-lock.service';

@Component({
  selector: 'app-success-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscape($event)',
  },
  template: `
    @if (open()) {
      <div class="modal-backdrop" (click)="closed.emit()">
        <div
          class="success-modal-card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="successModalTitle"
          aria-describedby="successModalDesc"
          (click)="$event.stopPropagation()"
        >
          <div
            class="success-modal-icon"
            [class.tone-neutral]="tone() === 'neutral'"
            aria-hidden="true"
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
              <path
                d="M5 13L9.5 17.5L19 7"
                [attr.stroke]="tone() === 'neutral' ? '#221E1E' : '#2A8191'"
                stroke-width="2.6"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </div>

          <h2 id="successModalTitle" class="success-modal-title">{{ title() }}</h2>
          <p id="successModalDesc" class="success-modal-message">{{ message() }}</p>

          <button
            type="button"
            class="success-modal-btn"
            [class.tone-neutral]="tone() === 'neutral'"
            (click)="closed.emit()"
          >
            {{ buttonLabel() }}
          </button>
        </div>
      </div>
    }
  `,
  styles: [`
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 1200;
      background: rgba(34, 30, 30, 0.45);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1rem;
      overscroll-behavior: contain;
      touch-action: none;
      animation: successBackdropIn 200ms ease forwards;
    }

    .success-modal-card {
      max-width: 420px;
      width: calc(100% - 2rem);
      max-height: calc(100dvh - 2rem);
      overflow-y: auto;
      overscroll-behavior: contain;
      touch-action: auto;
      border-radius: 28px;
      background: #FFFFFF;
      padding: 2rem;
      text-align: center;
      box-shadow: 0 24px 48px rgba(34, 30, 30, 0.16);
      display: flex;
      flex-direction: column;
      align-items: center;
      animation: successCardIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .success-modal-icon {
      width: 60px;
      height: 60px;
      border-radius: 50%;
      background-color: #E5F5F7;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      animation: successScaleIn 280ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    .success-modal-icon.tone-neutral {
      background-color: #F3EFE4;
    }

    .success-modal-title {
      font-family: var(--font-sans);
      font-weight: 800;
      font-size: 1.35rem;
      line-height: 1.25;
      color: #221E1E;
      margin: 1rem 0 0.5rem;
    }

    .success-modal-message {
      font-size: 1rem;
      color: #534D4A;
      line-height: 1.55;
      margin: 0 0 1.65rem;
    }

    .success-modal-btn {
      width: 100%;
      min-height: 50px;
      padding: 0 1.5rem;
      border-radius: 9999px;
      border: none;
      background-color: #2A8191;
      color: #FFFFFF;
      font-family: var(--font-sans);
      font-weight: 800;
      font-size: 1rem;
      cursor: pointer;
      transition: background-color 180ms ease;
    }

    .success-modal-btn:hover {
      background-color: #236D7A;
    }

    .success-modal-btn.tone-neutral {
      background-color: #221E1E;
      color: #FAF8F2;
    }

    .success-modal-btn.tone-neutral:hover {
      background-color: #3A3533;
    }

    .success-modal-btn:focus-visible {
      outline: 3px solid var(--brand-yellow);
      outline-offset: 2px;
    }

    @keyframes successBackdropIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes successCardIn {
      from { opacity: 0; transform: translateY(10px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @media (max-width: 480px) {
      .success-modal-card {
        padding: 1.65rem;
      }
    }
  `],
})
export class SuccessModalComponent {
  private readonly scrollLock = inject(ScrollLockService);

  readonly open = input.required<boolean>();
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly buttonLabel = input<string>('Entendido');
  readonly tone = input<'turquoise' | 'neutral'>('turquoise');
  readonly closed = output<void>();

  constructor() {
    effect((onCleanup) => {
      if (this.open()) {
        this.scrollLock.lock();
        onCleanup(() => this.scrollLock.unlock());
      }
    });
  }

  onEscape(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.closed.emit();
  }
}
