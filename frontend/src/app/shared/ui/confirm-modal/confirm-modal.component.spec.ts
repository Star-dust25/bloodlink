import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ConfirmModalComponent } from './confirm-modal.component';

@Component({
  standalone: true,
  imports: [ConfirmModalComponent],
  template: `
    <app-confirm-modal
      [open]="open()"
      [title]="title()"
      [message]="message()"
      [confirmLabel]="confirmLabel()"
      [cancelLabel]="cancelLabel()"
      [confirmTone]="confirmTone()"
      [icon]="icon()"
      [centered]="centered()"
      (confirm)="confirmedCount = confirmedCount + 1"
      (cancel)="cancelledCount = cancelledCount + 1"
    />
  `,
})
class ConfirmModalHostComponent {
  readonly open = signal(true);
  readonly title = signal('¿Salir sin guardar?');
  readonly message = signal('Perderás los cambios.');
  readonly confirmLabel = signal('Sí, salir');
  readonly cancelLabel = signal('Seguir aquí');
  readonly confirmTone = signal<'neutral' | 'primary' | 'danger' | 'dark'>('neutral');
  readonly icon = signal<'none' | 'logout'>('none');
  readonly centered = signal(false);

  confirmedCount = 0;
  cancelledCount = 0;
}

describe('ConfirmModalComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ConfirmModalHostComponent],
    }).compileComponents();
  });

  it('debe mantener el modo estándar retrocompatible (sin ícono ni centrado)', () => {
    const fixture = TestBed.createComponent(ConfirmModalHostComponent);
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('.modal-card') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.classList.contains('centered')).toBe(false);
    expect(card.querySelector('.modal-icon-circle')).toBeNull();
    expect(card.querySelector('.confirm-btn-dark')).toBeNull();

    (card.querySelector('.modal-btn-leave') as HTMLButtonElement).click();
    (card.querySelector('.modal-btn-stay') as HTMLButtonElement).click();
    expect(fixture.componentInstance.confirmedCount).toBe(1);
    expect(fixture.componentInstance.cancelledCount).toBe(1);
  });

  it('debe soportar modo centered, icon="logout" y confirmTone="dark"', () => {
    const fixture = TestBed.createComponent(ConfirmModalHostComponent);
    const host = fixture.componentInstance;
    host.centered.set(true);
    host.icon.set('logout');
    host.confirmTone.set('dark');
    host.title.set('¿Cerrar sesión?');
    host.confirmLabel.set('Cerrar sesión');
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('.modal-card') as HTMLElement;
    expect(card.classList.contains('centered')).toBe(true);
    expect(card.querySelector('.modal-icon-circle svg')).toBeTruthy();
    expect(card.querySelector('.modal-btn-leave.tone-dark.confirm-btn-dark')).toBeTruthy();

    (card.querySelector('.confirm-btn-dark') as HTMLButtonElement).click();
    expect(host.confirmedCount).toBe(1);
  });
});
