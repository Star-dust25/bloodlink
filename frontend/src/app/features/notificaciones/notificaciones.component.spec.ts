import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { RolUsuario } from '../../core/models/auth.model';
import {
  Notificacion,
  VerificacionCaducidadResponse,
} from '../../core/models/notificacion.model';
import { AuthService } from '../../core/services/auth.service';
import { NotificacionesService } from '../../core/services/notificaciones.service';
import { NotificacionesComponent } from './notificaciones.component';

function crearNotificacionesMock(): Notificacion[] {
  const base: Notificacion[] = [
    {
      id: 101,
      evento: 'UnidadProximaACaducar',
      canal: 'ALERTA_PANEL',
      destinatario: 'COORDINADOR_RED:HOSP-MINSA-01',
      mensaje:
        'ALERTA CADUCIDAD [ROJO]: Unidad UND-2026-0107 (O-) en HOSP-MINSA-01 vence el 2026-11-26 (-4 días restantes)',
      timestamp: '2026-11-29T20:11:05.033758-05:00',
    },
    {
      id: 102,
      evento: 'UnidadProximaACaducar',
      canal: 'ALERTA_PANEL',
      destinatario: 'COORDINADOR_RED:HOSP-ESSALUD-04',
      mensaje:
        'ALERTA CADUCIDAD [AMARILLO]: Unidad UND-2026-0205 (A+) en HOSP-ESSALUD-04 vence el 2026-12-03 (4 días restantes)',
      timestamp: '2026-11-29T19:45:00-05:00',
    },
    {
      id: 103,
      evento: 'StockCriticoDetectado',
      canal: 'SMS',
      destinatario: 'Maria Fernanda Quispe (DON-2026-4401)',
      mensaje:
        '[MINSA BloodLink] Estimado(a) Maria Fernanda Quispe, requerimos donación urgente de sangre O+ en HOSP-MINSA-01. Acérquese con su DNI.',
      timestamp: '2026-11-29T18:30:00-05:00',
    },
    {
      id: 104,
      evento: 'StockCriticoDetectado',
      canal: 'EMAIL',
      destinatario: 'mquispe@ciudadano.pe',
      mensaje:
        '[MINSA BloodLink] Estimado(a) Maria Fernanda Quispe, requerimos donación urgente de sangre O+ en HOSP-MINSA-02.',
      timestamp: '2026-11-29T18:20:00-05:00',
    },
    {
      id: 105,
      evento: 'EmergenciaReservada',
      canal: 'ALERTA_PANEL',
      destinatario: 'DESPACHO:CLIN-PRIV-01->HOSP-MINSA-01',
      mensaje: 'Emergencia SOL-2026-009 atendida (RED_EXTERNA): 2 unidades O+ reservadas en CLIN-PRIV-01 para HOSP-MINSA-01',
      timestamp: '2026-11-29T17:10:00-05:00',
    },
  ];

  for (let i = 6; i <= 12; i++) {
    base.push({
      id: 100 + i,
      evento: 'UnidadRegistrada',
      canal: 'ALERTA_PANEL',
      destinatario: 'BANCO:HOSP-MINSA-01',
      mensaje: `Nueva unidad BL-MINSA01-202600${i} (A-) ingresada en banco HOSP-MINSA-01`,
      timestamp: `2026-11-28T1${i % 9}:00:00-05:00`,
    });
  }

  return base;
}

describe('NotificacionesComponent', () => {
  const roleSignal = signal<RolUsuario>('PERSONAL_BANCO');
  let mockList: Notificacion[] = [];
  let jobCalls = 0;

  let mockJobResponse: VerificacionCaducidadResponse;

  const mockNotificacionesService = {
    listarNotificaciones: () => of(mockList),
    ejecutarVerificacionCaducidad: () => {
      jobCalls++;
      return of(mockJobResponse);
    },
  };

  const mockAuthService = {
    hasRole: (roles: readonly RolUsuario[]) => roles.includes(roleSignal()),
  };

  beforeEach(async () => {
    localStorage.removeItem('bloodlink_notificaciones_view');
    localStorage.removeItem('bloodlink_notificaciones_cols_v1');
    roleSignal.set('PERSONAL_BANCO');
    mockList = crearNotificacionesMock();
    jobCalls = 0;
    mockJobResponse = {
      totalDetectadas: 2,
      unidadesMarcadasVencidas: 2,
      alertasPublicadas: 2,
      unidades: [],
      ejecutadoEn: '2026-11-29T20:15:00-05:00',
    };

    await TestBed.configureTestingModule({
      imports: [NotificacionesComponent],
      providers: [
        { provide: NotificacionesService, useValue: mockNotificacionesService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();
  });

  it('debe mostrar "Revisar vencimientos" solo para PERSONAL_BANCO y COORDINADOR y abrir SuccessModal', () => {
    const fixture = TestBed.createComponent(NotificacionesComponent);
    fixture.detectChanges();

    // PERSONAL_BANCO ve el botón
    const btnBanco = fixture.nativeElement.querySelector('app-page-header button.btn-primary') as HTMLButtonElement | null;
    expect(btnBanco).toBeTruthy();
    expect(btnBanco?.textContent).toContain('Revisar vencimientos');

    // Al hacer clic ejecuta el job y abre SuccessModal
    btnBanco?.click();
    fixture.detectChanges();
    expect(jobCalls).toBe(1);
    const modal = fixture.nativeElement.querySelector('.success-modal-card') as HTMLElement | null;
    expect(modal).toBeTruthy();
    expect(modal?.textContent).toContain('Revisión completada');
    expect(modal?.textContent).toContain('Se marcaron 2 unidades como vencidas y se emitieron 2 alertas nuevas.');

    // COORDINADOR ve el botón
    roleSignal.set('COORDINADOR');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-page-header button.btn-primary')).toBeTruthy();

    // MEDICO NO ve el botón
    roleSignal.set('MEDICO');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-page-header button.btn-primary')).toBeNull();
  });

  it('debe mostrar mensaje claro cuando la revisión idempotente no genera cambios ni alertas nuevas', () => {
    mockJobResponse = {
      totalDetectadas: 1,
      unidadesMarcadasVencidas: 0,
      alertasPublicadas: 0,
      unidades: [],
      ejecutadoEn: '2026-11-29T20:20:00-05:00',
    };

    const fixture = TestBed.createComponent(NotificacionesComponent);
    fixture.detectChanges();

    const btnBanco = fixture.nativeElement.querySelector('app-page-header button.btn-primary') as HTMLButtonElement | null;
    btnBanco?.click();
    fixture.detectChanges();

    const modal = fixture.nativeElement.querySelector('.success-modal-card') as HTMLElement | null;
    expect(modal).toBeTruthy();
    expect(modal?.textContent).toContain('Revisión completada');
    expect(modal?.textContent).toContain(
      'Todo está al día. No se encontraron nuevas unidades vencidas ni alertas pendientes.'
    );
  });

  it('debe formatear en lenguaje humano destinatario, mensaje, tipo y fecha sin códigos crudos ni ISO', () => {
    const fixture = TestBed.createComponent(NotificacionesComponent);
    fixture.detectChanges();

    const bodyText = fixture.nativeElement.querySelector('tbody')?.textContent ?? '';

    expect(bodyText).toContain('Unidad vencida');
    expect(bodyText).toContain('Próxima a vencer');
    expect(bodyText).toContain('Coordinador · Hospital Santa Rosa');
    expect(bodyText).toContain('Hospital Santa Rosa');
    expect(bodyText).toContain('Hospital Cayetano Heredia');
    expect(bodyText).toContain('26 nov 2026');
    expect(bodyText).toContain('vencida hace 4 días');

    // Cero textos técnicos ni fechas ISO crudas en la tabla renderizada
    expect(bodyText).not.toContain('COORDINADOR_RED:');
    expect(bodyText).not.toContain('HOSP-MINSA-01');
    expect(bodyText).not.toContain('ALERTA CADUCIDAD [ROJO]:');
    expect(bodyText).not.toContain('-4 días restantes');
    expect(bodyText).not.toContain('2026-11-29T20:11:05');
  });

  it('debe filtrar por medio, buscar texto, paginar, alternar a Tarjetas y tener cero <select> nativos', () => {
    const fixture = TestBed.createComponent(NotificacionesComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('select').length).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(10);
    expect(fixture.nativeElement.textContent).toContain('1–10 de 12 avisos');

    // Cambiar tamaño de página a 5
    fixture.componentInstance.cambiarFilasPorPagina('5');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(5);
    expect(fixture.nativeElement.textContent).toContain('1–5 de 12 avisos');

    // Filtrar por píldora "Correo" (1 aviso EMAIL en mock)
    const pills = fixture.nativeElement.querySelectorAll('.inv-bolsas-filters [role="tab"]') as NodeListOf<HTMLButtonElement>;
    pills[2].click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('mquispe@ciudadano.pe');

    // Volver a Todos y buscar por código de unidad
    pills[0].click();
    fixture.detectChanges();

    const searchInput = fixture.nativeElement.querySelector('.code-search-input') as HTMLInputElement;
    searchInput.value = 'UND-2026-0107';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('UND-2026-0107');

    // Limpiar búsqueda y alternar a vista Tarjetas
    (fixture.nativeElement.querySelector('.code-search-clear') as HTMLButtonElement).click();
    fixture.detectChanges();

    const viewBtns = fixture.nativeElement.querySelectorAll('.emerg-toolbar-utils .view-seg-btn') as NodeListOf<HTMLButtonElement>;
    viewBtns[1].click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.emerg-table')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.notif-grid-card').length).toBe(5);
  });

  it('debe soportar reordenamiento, redimensionado de columnas (4 resizers) y restablecimiento', () => {
    const fixture = TestBed.createComponent(NotificacionesComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.btn-reset-cols')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.col-resizer').length).toBe(4);

    const comp = fixture.componentInstance as unknown as {
      columnas: () => Array<{ id: 'tipo' | 'medio' | 'destinatario' | 'mensaje' | 'fecha'; width: number; minWidth: number }>;
      onColDragStart: (e: DragEvent, id: 'tipo' | 'medio') => void;
      onColDragOver: (e: DragEvent, id: 'tipo' | 'medio') => void;
      onColDrop: (e: DragEvent, id: 'tipo' | 'medio') => void;
      onResizeStart: (e: PointerEvent, col: { id: 'tipo' | 'medio'; width: number; minWidth: number }) => void;
    };

    const fakeDrag = { preventDefault: () => {} } as unknown as DragEvent;
    comp.onColDragStart(fakeDrag, 'tipo');
    comp.onColDragOver(fakeDrag, 'medio');
    fixture.detectChanges();

    const headers = fixture.nativeElement.querySelectorAll('thead th') as NodeListOf<HTMLTableCellElement>;
    expect(headers[0].classList.contains('col-dragging')).toBe(true);
    expect(headers[1].classList.contains('col-drop-th')).toBe(true);
    expect(headers[1].classList.contains('col-drop-after')).toBe(true);

    comp.onColDrop(fakeDrag, 'medio');
    fixture.detectChanges();

    expect(comp.columnas()[0].id).toBe('medio');
    expect(comp.columnas()[1].id).toBe('tipo');

    // Simular resize de columna 'tipo' (ahora índice 1)
    const colTipo = comp.columnas()[1];
    comp.onResizeStart(
      { clientX: 100, preventDefault: () => {}, stopPropagation: () => {} } as unknown as PointerEvent,
      colTipo as { id: 'tipo'; width: number; minWidth: number }
    );
    fixture.detectChanges();
    expect(document.body.classList.contains('col-resizing-active')).toBe(true);

    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 150 }));
    window.dispatchEvent(new PointerEvent('pointerup'));
    fixture.detectChanges();

    expect(document.body.classList.contains('col-resizing-active')).toBe(false);
    expect(comp.columnas()[1].width).toBe(250);

    // Doble clic restablece ancho individual
    const resizers = fixture.nativeElement.querySelectorAll('.col-resizer') as NodeListOf<HTMLElement>;
    resizers[1].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    fixture.detectChanges();
    expect(comp.columnas()[1].width).toBe(200);

    // Botón Restablecer columnas vuelve al orden original
    const resetBtn = fixture.nativeElement.querySelector('.btn-reset-cols') as HTMLButtonElement | null;
    expect(resetBtn).toBeTruthy();
    resetBtn?.click();
    fixture.detectChanges();

    expect(comp.columnas()[0].id).toBe('tipo');
    expect(fixture.nativeElement.querySelector('.btn-reset-cols')).toBeNull();
  });
});
