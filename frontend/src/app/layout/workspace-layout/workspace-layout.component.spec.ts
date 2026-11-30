import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RolUsuario, UsuarioDTO } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { WorkspaceLayoutComponent } from './workspace-layout.component';

describe('WorkspaceLayoutComponent', () => {
  let logoutCalls = 0;
  const userSignal = signal<UsuarioDTO | null>(null);
  const roleSignal = signal<RolUsuario | null>('PERSONAL_BANCO');

  const mockAuthService = {
    currentUser: userSignal.asReadonly(),
    currentRole: roleSignal.asReadonly(),
    logout: () => {
      logoutCalls++;
    },
  };

  beforeEach(async () => {
    logoutCalls = 0;
    roleSignal.set('PERSONAL_BANCO');
    userSignal.set({
      id: 1,
      nombreCompleto: 'Lic. María Torres',
      email: 'banco@bloodlink.gob.pe',
      rol: 'PERSONAL_BANCO',
      hospitalId: 'HOSP-MINSA-01',
    });

    await TestBed.configureTestingModule({
      imports: [WorkspaceLayoutComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();
  });

  it('al pulsar "Cerrar sesión" debe abrir ConfirmModalComponent centrado con tono dark sin ejecutar logout inmediato', () => {
    const fixture = TestBed.createComponent(WorkspaceLayoutComponent);
    fixture.detectChanges();

    const logoutBtn = fixture.nativeElement.querySelector('.logout-btn') as HTMLButtonElement | null;
    expect(logoutBtn).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();

    logoutBtn?.click();
    fixture.detectChanges();

    expect(logoutCalls).toBe(0);
    const dialog = fixture.nativeElement.querySelector('.modal-card[role="dialog"]') as HTMLElement | null;
    expect(dialog).toBeTruthy();
    expect(dialog?.classList.contains('centered')).toBe(true);
    expect(dialog?.textContent).toContain('¿Cerrar sesión?');
    expect(dialog?.textContent).toContain('Tendrás que volver a ingresar tus credenciales para acceder a BloodLink.');
    expect(dialog?.querySelector('.modal-icon-circle')).toBeTruthy();
    expect(dialog?.querySelector('.confirm-btn-dark')).toBeTruthy();
  });

  it('al pulsar "Seguir aquí" o presionar Escape debe cerrar el modal manteniendo la sesión activa', () => {
    const fixture = TestBed.createComponent(WorkspaceLayoutComponent);
    fixture.detectChanges();

    const logoutBtn = fixture.nativeElement.querySelector('.logout-btn') as HTMLButtonElement;
    logoutBtn.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeTruthy();

    const stayBtn = fixture.nativeElement.querySelector('.modal-btn-stay') as HTMLButtonElement;
    expect(stayBtn.textContent).toContain('Seguir aquí');
    stayBtn.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(logoutCalls).toBe(0);

    // Reabrir y cerrar con Escape
    logoutBtn.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeTruthy();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(logoutCalls).toBe(0);
  });

  it('al confirmar "Cerrar sesión" dentro del modal debe cerrarlo y ejecutar authService.logout()', () => {
    const fixture = TestBed.createComponent(WorkspaceLayoutComponent);
    fixture.detectChanges();

    const logoutBtn = fixture.nativeElement.querySelector('.logout-btn') as HTMLButtonElement;
    logoutBtn.click();
    fixture.detectChanges();

    const confirmBtn = fixture.nativeElement.querySelector('.confirm-btn-dark') as HTMLButtonElement;
    expect(confirmBtn.textContent).toContain('Cerrar sesión');
    confirmBtn.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(logoutCalls).toBe(1);
  });
});
