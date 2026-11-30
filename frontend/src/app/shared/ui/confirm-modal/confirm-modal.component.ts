import { ChangeDetectionStrategy, Component, effect, inject, input, output } from '@angular/core';
import { ScrollLockService } from '../../../core/services/scroll-lock.service';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscape($event)',
  },
  template: `
    @if (open()) {
      <div class="modal-backdrop" (click)="onBackdropClick()">
        <div
          class="modal-card"
          [class.centered]="centered()"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirmModalTitle"
          aria-describedby="confirmModalDesc"
          (click)="$event.stopPropagation()"
        >
          @if (icon() === 'logout') {
            <div class="modal-icon-circle" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path
                  d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"
                  stroke="#221E1E"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
                <path
                  d="M16 17l5-5-5-5"
                  stroke="#221E1E"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
                <path
                  d="M21 12H9"
                  stroke="#221E1E"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </div>
          }

          <h2 id="confirmModalTitle" class="modal-title">{{ title() }}</h2>
          <p id="confirmModalDesc" class="modal-message">{{ message() }}</p>

          <div class="modal-actions">
            <button
              type="button"
              class="modal-btn modal-btn-stay"
              [class.tone-neutral]="confirmTone() !== 'neutral'"
              [disabled]="busy()"
              (click)="cancel.emit()"
            >
              {{ cancelLabel() }}
            </button>
            <button
              type="button"
              class="modal-btn modal-btn-leave"
              [class.tone-primary]="confirmTone() === 'primary'"
              [class.tone-danger]="confirmTone() === 'danger'"
              [class.tone-dark]="confirmTone() === 'dark'"
              [class.confirm-btn-dark]="confirmTone() === 'dark'"
              [disabled]="busy()"
              (click)="confirm.emit()"
            >
              {{ confirmLabel() }}
            </button>
          </div>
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
      backdrop-filter: blur(6px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1rem;
      overscroll-behavior: contain;
      touch-action: none;
      animation: modalBackdropFade 200ms ease forwards;
    }

    .modal-card {
      max-width: 440px;
      width: calc(100% - 2rem);
      max-height: calc(100dvh - 2rem);
      overflow-y: auto;
      overscroll-behavior: contain;
      touch-action: auto;
      border-radius: 28px;
      background: #FFFFFF;
      padding: 2rem;
      box-shadow: 0 24px 48px rgba(34, 30, 30, 0.16);
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
      animation: modalCardSlide 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .modal-card.centered {
      max-width: 400px;
      width: calc(100vw - 2rem);
      padding: 2rem 1.85rem 1.75rem;
      align-items: center;
      text-align: center;
    }

    .modal-icon-circle {
      width: 56px;
      height: 56px;
      border-radius: 9999px;
      background-color: #F3EFE4;
      border: 1px solid #E6DFCE;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .modal-title {
      font-family: var(--font-sans);
      font-weight: 800;
      font-size: 1.35rem;
      line-height: 1.25;
      color: #221E1E;
      margin: 0;
    }

    .modal-card.centered .modal-title {
      font-weight: 900;
      font-size: 1.35rem;
    }

    .modal-message {
      font-size: 1rem;
      color: #534D4A;
      line-height: 1.55;
      margin: 0;
    }

    .modal-card.centered .modal-message {
      max-width: 34ch;
      line-height: 1.5;
    }

    .modal-actions {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-top: 0.65rem;
    }

    .modal-card.centered .modal-actions {
      width: 100%;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.75rem;
    }

    .modal-btn {
      flex: 1;
      min-height: 50px;
      padding: 0 1.25rem;
      border-radius: 9999px;
      border: none;
      font-family: var(--font-sans);
      font-weight: 800;
      font-size: 1rem;
      cursor: pointer;
      transition: background-color 180ms ease, transform 160ms ease;
    }

    .modal-btn:disabled {
      opacity: 0.65;
      cursor: wait;
    }

    .modal-btn-stay,
    .modal-btn-leave.tone-primary {
      background-color: #F7CC51;
      color: #221E1E;
    }

    .modal-btn-stay:hover:not(:disabled),
    .modal-btn-leave.tone-primary:hover:not(:disabled) {
      background-color: var(--brand-yellow-hover);
    }

    .modal-btn-leave,
    .modal-btn-stay.tone-neutral {
      background-color: #F3EFE4;
      color: #221E1E;
    }

    .modal-btn-leave:hover:not(:disabled),
    .modal-btn-stay.tone-neutral:hover:not(:disabled) {
      background-color: #EAE4D5;
    }

    .modal-btn-leave.tone-danger {
      background-color: #C9353F;
      color: #FFFFFF;
    }

    .modal-btn-leave.tone-danger:hover:not(:disabled) {
      background-color: #AD2A33;
    }

    .modal-btn-leave.tone-dark,
    .confirm-btn-dark {
      background-color: #221E1E;
      color: #FAF8F2;
    }

    .modal-btn-leave.tone-dark:hover:not(:disabled),
    .confirm-btn-dark:hover:not(:disabled) {
      background-color: #332E2E;
    }

    .modal-btn:focus-visible {
      outline: 3px solid var(--brand-turquoise);
      outline-offset: 2px;
    }

    @keyframes modalBackdropFade {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes modalCardSlide {
      from { opacity: 0; transform: translateY(10px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @media (max-width: 480px) {
      .modal-card {
        padding: 1.65rem;
      }
      .modal-card:not(.centered) .modal-actions {
        flex-direction: column;
        align-items: stretch;
      }
    }

    @media (max-width: 380px) {
      .modal-card.centered .modal-actions {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class ConfirmModalComponent {
  private readonly scrollLock = inject(ScrollLockService);

  readonly open = input<boolean>(false);
  readonly title = input<string>('¿Salir sin guardar?');
  readonly message = input<string>('Si vuelves al inicio ahora, perderás los datos que ingresaste.');
  readonly confirmLabel = input<string>('Sí, salir');
  readonly cancelLabel = input<string>('Seguir aquí');
  readonly confirmTone = input<'neutral' | 'primary' | 'danger' | 'dark'>('neutral');
  readonly icon = input<'none' | 'logout'>('none');
  readonly centered = input<boolean>(false);
  readonly busy = input<boolean>(false);

  readonly confirm = output<void>();
  readonly cancel = output<void>();

  constructor() {
    effect((onCleanup) => {
      if (this.open()) {
        this.scrollLock.lock();
        onCleanup(() => this.scrollLock.unlock());
      }
    });
  }

  onBackdropClick(): void {
    if (this.busy()) return;
    this.cancel.emit();
  }

  onEscape(event: Event): void {
    if (!this.open() || this.busy()) return;
    event.stopPropagation();
    this.cancel.emit();
  }
}
