import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { RolUsuario } from '../../core/models/auth.model';
import { DashboardMetricas } from '../../core/models/reporte.model';
import { AuthService } from '../../core/services/auth.service';
import { ReportesService } from '../../core/services/reportes.service';
import { DashboardComponent } from './dashboard.component';

function crearDashboardMock(overrides?: Partial<DashboardMetricas>): DashboardMetricas {
  return {
    totalBancosRed: 4,
    totalUnidadesDisponibles: 17,
    unidadesProximasACaducar7d: 2,
    unidadesAlertaRoja3d: 1,
    totalEmergencias: 6,
    emergenciasActivas: 4,
    emergenciasAtendidas: 1,
    tiempoPromedioMatchingMs: 8.8,
    donantesHabilitados: 4,
    stockPorTipoSangre: [
      { grupoSanguineo: 'O+', tipoSangre: 'O', factorRh: '+', unidadesDisponibles: 7, unidadesReservadas: 2 },
      { grupoSanguineo: 'O-', tipoSangre: 'O', factorRh: '-', unidadesDisponibles: 1, unidadesReservadas: 1 },
      { grupoSanguineo: 'A+', tipoSangre: 'A', factorRh: '+', unidadesDisponibles: 4, unidadesReservadas: 0 },
      { grupoSanguineo: 'A-', tipoSangre: 'A', factorRh: '-', unidadesDisponibles: 3, unidadesReservadas: 0 },
      { grupoSanguineo: 'B+', tipoSangre: 'B', factorRh: '+', unidadesDisponibles: 2, unidadesReservadas: 0 },
      { grupoSanguineo: 'B-', tipoSangre: 'B', factorRh: '-', unidadesDisponibles: 0, unidadesReservadas: 0 },
      { grupoSanguineo: 'AB+', tipoSangre: 'AB', factorRh: '+', unidadesDisponibles: 0, unidadesReservadas: 0 },
      { grupoSanguineo: 'AB-', tipoSangre: 'AB', factorRh: '-', unidadesDisponibles: 0, unidadesReservadas: 0 },
    ],
    emergenciasPorEstado: [
      { estado: 'Reservada', cantidad: 2 },
      { estado: 'En Espera de Donantes', cantidad: 2 },
      { estado: 'Atendida', cantidad: 1 },
      { estado: 'Cancelada', cantidad: 1 },
    ],
    ultimasNotificaciones: [],
    generadoEn: '2026-11-29T20:00:00-05:00',
    ...overrides,
  };
}

describe('DashboardComponent', () => {
  const roleSignal = signal<RolUsuario>('MEDICO');
  let mockMetricas: DashboardMetricas;

  const mockReportesService = {
    obtenerDashboard: () => of(mockMetricas),
  };

  const mockAuthService = {
    currentRole: () => roleSignal(),
    hasRole: (roles: readonly RolUsuario[]) => roles.includes(roleSignal()),
  };

  beforeEach(async () => {
    roleSignal.set('MEDICO');
    mockMetricas = crearDashboardMock();

    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        { provide: ReportesService, useValue: mockReportesService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();
  });

  it('debe ocultar métricas técnicas, corregir plurales/barras en 0 y eliminar accesos rápidos duplicados', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent ?? '';

    expect(text).toContain('Resumen general');
    expect(text).not.toContain('Tiempo de respuesta');
    expect(text).not.toContain('8.8 ms');
    expect(text).not.toContain('Accesos rápidos');
    expect(text).not.toContain('ACCESOS RÁPIDOS');

    // Plurales y singulares exactos
    expect(text).toContain('1 disponible');
    expect(text).toContain('1 reservada');
    expect(text).toContain('7 disponibles');
    expect(text).toContain('2 reservadas');
    expect(text).toContain('Sin stock');

    // Las barras con stock 0 deben tener width 0%
    const barFills = fixture.nativeElement.querySelectorAll('.dash-bar-fill') as NodeListOf<HTMLElement>;
    expect(barFills[5].style.width).toBe('0%'); // B-
  });

  it('debe calcular emergencias activas correctamente y mostrar el bloque "Requiere atención"', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Emergencias activas');
    expect(text).toContain('2 reservadas · 2 buscando');

    expect(text).toContain('Requiere atención');
    expect(text).toContain('Sin stock disponible');
    expect(text).toContain('B-');
    expect(text).toContain('AB+');
    expect(text).toContain('AB-');
    expect(text).toContain('2 unidades próximas a vencer');
    expect(text).toContain('2 emergencias buscando donantes');

    // Caso estable sin alertas prioritarias
    mockMetricas = crearDashboardMock({
      unidadesProximasACaducar7d: 0,
      unidadesAlertaRoja3d: 0,
      stockPorTipoSangre: crearDashboardMock().stockPorTipoSangre.map((s) => ({
        ...s,
        unidadesDisponibles: 4,
      })),
      emergenciasPorEstado: [
        { estado: 'Reservada', cantidad: 0 },
        { estado: 'En Espera de Donantes', cantidad: 0 },
        { estado: 'Atendida', cantidad: 3 },
        { estado: 'Cancelada', cantidad: 0 },
      ],
    });

    const fixtureStable = TestBed.createComponent(DashboardComponent);
    fixtureStable.detectChanges();
    const stableText = fixtureStable.nativeElement.textContent ?? '';
    expect(stableText).toContain('Sin solicitudes activas');
    expect(stableText).toContain('Red estable. No hay alertas prioritarias en este momento.');
  });

  it('debe ajustar la acción primaria y enlace de donantes según el rol del usuario', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();

    // MEDICO: botón "Nueva solicitud", donantes en solo lectura (no <a>)
    expect(fixture.nativeElement.querySelector('a[href="/emergencias/nueva"]')?.textContent).toContain('Nueva solicitud');
    expect(fixture.nativeElement.querySelector('a[href="/inventario/nueva"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/donantes"]')).toBeNull();

    // PERSONAL_BANCO: botón "Registrar unidad" y donantes clicable
    roleSignal.set('PERSONAL_BANCO');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/inventario/nueva"]')?.textContent).toContain('Registrar unidad');
    expect(fixture.nativeElement.querySelector('a[href="/emergencias/nueva"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/donantes"]')).toBeTruthy();

    // COORDINADOR: sin botón amarillo extra y donantes clicable
    roleSignal.set('COORDINADOR');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.dash-head-actions a.btn-primary')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/donantes"]')).toBeTruthy();
  });
});
