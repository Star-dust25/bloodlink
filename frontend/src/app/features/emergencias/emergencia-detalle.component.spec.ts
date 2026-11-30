import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { EmergenciaMatchingResponseDTO } from '../../core/models/emergencia.model';
import { AuthService } from '../../core/services/auth.service';
import { EmergenciasService } from '../../core/services/emergencias.service';
import { EmergenciaDetalleComponent } from './emergencia-detalle.component';

@Component({
  standalone: true,
  imports: [EmergenciaDetalleComponent],
  template: `<app-emergencia-detalle [solicitudId]="'SOL-2026-DET01'" />`,
})
class HostTestComponent {}

describe('EmergenciaDetalleComponent', () => {
  let confirmarCalls = 0;
  let cancelarCalls = 0;
  let lastMotivo = '';

  const baseSolicitud: EmergenciaMatchingResponseDTO = {
    solicitudId: 'SOL-2026-DET01',
    estadoSolicitud: 'Reservada',
    origenAsignacion: 'RED_EXTERNA',
    hospitalOrigenId: 'HOSP-MINSA-01',
    tipoSangreReq: 'AB',
    factorRhReq: '-',
    cantidadReq: 6,
    urgencia: 'MEDIA',
    bancoAsignado: {
      bancoId: 'HOSP-ESSALUD-04',
      nombre: 'Hospital Regional José Cayetano Heredia',
      distanciaKm: 2.4,
      tiempoEstimadoMin: 8,
    },
    unidadesAsignadas: [],
    tiempoRespuestaMatchingMs: 15,
    fallbackJurisdiccionUsado: false,
    fechaHora: '2026-11-24T12:33:03-05:00',
  };

  const mockEmergenciasService = {
    obtenerSolicitud: () => of({ ...baseSolicitud }),
    confirmarTransfusion: () => {
      confirmarCalls++;
      return of({ ...baseSolicitud, estadoSolicitud: 'Atendida' as const });
    },
    cancelarSolicitud: (_id: string, body: { motivo: string }) => {
      cancelarCalls++;
      lastMotivo = body.motivo;
      return of({
        ...baseSolicitud,
        estadoSolicitud: 'Cancelada' as const,
        motivoCancelacion: body.motivo,
      });
    },
  };

  const mockAuthService = {
    currentRole: () => 'MEDICO' as const,
    hasRole: (roles: readonly string[]) => roles.includes('MEDICO'),
  };

  beforeEach(async () => {
    confirmarCalls = 0;
    cancelarCalls = 0;
    lastMotivo = '';

    await TestBed.configureTestingModule({
      imports: [HostTestComponent],
      providers: [
        provideRouter([]),
        { provide: EmergenciasService, useValue: mockEmergenciasService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();
  });

  it('debe mostrar fecha legible, nombres humanos, franja sin unidades y cero tarjetas inferiores de acción', () => {
    const fixture = TestBed.createComponent(HostTestComponent);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Hospital Santa Rosa');
    expect(text).toContain('Hospital Cayetano Heredia');
    expect(text).toContain('Sin bolsas reservadas por el momento.');
    expect(text).not.toContain('2026-11-24T12:33:03');
    expect(text).not.toContain('TIEMPO DE BÚSQUEDA');
    expect(fixture.nativeElement.querySelector('.detail-actions-two')).toBeNull();
    expect(fixture.nativeElement.querySelector('#motivoCancelacionInput')).toBeNull();
    expect(fixture.nativeElement.querySelector('.menu-dots-btn')).toBeTruthy();
  });

  it('debe ejecutar el flujo de cancelar solicitud en 2 modales desde el menú de 3 puntos', () => {
    const fixture = TestBed.createComponent(HostTestComponent);
    fixture.detectChanges();

    const dotsBtn = fixture.nativeElement.querySelector('.menu-dots-btn') as HTMLButtonElement;
    dotsBtn.click();
    fixture.detectChanges();

    const menu = fixture.nativeElement.querySelector('[role="menu"]') as HTMLElement | null;
    expect(menu).toBeTruthy();

    const menuItems = fixture.nativeElement.querySelectorAll('[role="menuitem"]') as NodeListOf<HTMLButtonElement>;
    expect(menuItems.length).toBe(2);
    expect(menuItems[0].textContent).toContain('Confirmar atención');
    expect(menuItems[1].textContent).toContain('Cancelar solicitud');

    // Abrir modal de motivo
    menuItems[1].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="menu"]')).toBeNull();

    const reasonDialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(reasonDialog?.textContent).toContain('Cancelar solicitud');

    // Intentar continuar sin motivo -> bloquea y muestra .field-error
    const nextBtn = fixture.nativeElement.querySelector('.reason-btn-next') as HTMLButtonElement;
    nextBtn.click();
    fixture.detectChanges();
    expect(cancelarCalls).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('Ingresa el motivo de cancelación para continuar.');

    // Ingresar motivo válido y avanzar a modal de advertencia
    const input = fixture.nativeElement.querySelector('#motivoCancelacionInput') as HTMLInputElement;
    input.value = 'Paciente trasladado a otro centro';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    nextBtn.click();
    fixture.detectChanges();

    const warnDialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(warnDialog).toBeTruthy();
    expect(warnDialog?.textContent).toContain('¿Confirmar cancelación?');
    expect(warnDialog?.textContent).toContain('Paciente trasladado a otro centro');
    expect(cancelarCalls).toBe(0);

    // Confirmar cancelación final -> debe mostrar <app-success-modal> con scroll bloqueado
    const confirmCancelBtn = fixture.nativeElement.querySelector('.modal-btn-leave') as HTMLButtonElement;
    confirmCancelBtn.click();
    fixture.detectChanges();

    expect(cancelarCalls).toBe(1);
    expect(lastMotivo).toBe('Paciente trasladado a otro centro');
    expect(fixture.nativeElement.querySelector('.menu-dots-btn')).toBeNull();

    const successDialog = fixture.nativeElement.querySelector('.success-modal-card') as HTMLElement | null;
    expect(successDialog).toBeTruthy();
    expect(successDialog?.textContent).toContain('Solicitud cancelada');
    expect(document.documentElement.classList.contains('modal-scroll-locked')).toBe(true);

    const understoodBtn = fixture.nativeElement.querySelector('.success-modal-btn') as HTMLButtonElement;
    understoodBtn.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.success-modal-card')).toBeNull();
    expect(document.documentElement.classList.contains('modal-scroll-locked')).toBe(false);
  });

  it('debe abrir el modal desde el menú de 3 puntos al elegir Confirmar atención y mostrar modal de éxito', () => {
    const fixture = TestBed.createComponent(HostTestComponent);
    fixture.detectChanges();

    const dotsBtn = fixture.nativeElement.querySelector('.menu-dots-btn') as HTMLButtonElement;
    dotsBtn.click();
    fixture.detectChanges();

    const menuItems = fixture.nativeElement.querySelectorAll('[role="menuitem"]') as NodeListOf<HTMLButtonElement>;
    menuItems[0].click();
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(dialog).toBeTruthy();
    expect(dialog?.textContent).toContain('¿Confirmar atención?');
    expect(confirmarCalls).toBe(0);

    const acceptBtn = fixture.nativeElement.querySelector('.modal-btn-leave') as HTMLButtonElement;
    acceptBtn.click();
    fixture.detectChanges();

    expect(confirmarCalls).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Atendida');
    expect(fixture.nativeElement.querySelector('.menu-dots-btn')).toBeNull();

    const successDialog = fixture.nativeElement.querySelector('.success-modal-card') as HTMLElement | null;
    expect(successDialog).toBeTruthy();
    expect(successDialog?.textContent).toContain('Atención confirmada');
    expect(document.documentElement.classList.contains('modal-scroll-locked')).toBe(true);

    const understoodBtn = fixture.nativeElement.querySelector('.success-modal-btn') as HTMLButtonElement;
    understoodBtn.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.success-modal-card')).toBeNull();
    expect(document.documentElement.classList.contains('modal-scroll-locked')).toBe(false);
  });

  it('debe mantener el scroll bloqueado entre modales encadenados y liberarlo al cerrar o destruir', () => {
    const fixture = TestBed.createComponent(HostTestComponent);
    fixture.detectChanges();

    expect(document.documentElement.classList.contains('modal-scroll-locked')).toBe(false);
    expect(document.body.classList.contains('modal-scroll-locked')).toBe(false);

    // Abrir modal de motivo
    const dotsBtn = fixture.nativeElement.querySelector('.menu-dots-btn') as HTMLButtonElement;
    dotsBtn.click();
    fixture.detectChanges();
    const menuItems = fixture.nativeElement.querySelectorAll('[role="menuitem"]') as NodeListOf<HTMLButtonElement>;
    menuItems[1].click();
    fixture.detectChanges();

    expect(document.documentElement.classList.contains('modal-scroll-locked')).toBe(true);
    expect(document.body.classList.contains('modal-scroll-locked')).toBe(true);

    // Pasar al segundo modal (advertencia final)
    const input = fixture.nativeElement.querySelector('#motivoCancelacionInput') as HTMLInputElement;
    input.value = 'Paciente derivado a otra unidad';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const nextBtn = fixture.nativeElement.querySelector('.reason-btn-next') as HTMLButtonElement;
    nextBtn.click();
    fixture.detectChanges();

    expect(document.documentElement.classList.contains('modal-scroll-locked')).toBe(true);
    expect(document.body.classList.contains('modal-scroll-locked')).toBe(true);

    // Destruir el componente con modal abierto debe limpiar el scroll lock automáticamente
    fixture.destroy();
    expect(document.documentElement.classList.contains('modal-scroll-locked')).toBe(false);
    expect(document.body.classList.contains('modal-scroll-locked')).toBe(false);
  });
});
