import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { EmergenciaMatchingResponseDTO } from '../../core/models/emergencia.model';
import { AuthService } from '../../core/services/auth.service';
import { EmergenciasService } from '../../core/services/emergencias.service';
import { EmergenciasListComponent } from './emergencias-list.component';

function crearSolicitudesMock(total: number): EmergenciaMatchingResponseDTO[] {
  return Array.from({ length: total }, (_, idx) => {
    const num = String(idx + 1).padStart(3, '0');
    return {
      solicitudId: `SOL-2026-${num}`,
      estadoSolicitud: idx % 2 === 0 ? 'Reservada' : 'En Espera de Donantes',
      origenAsignacion: idx % 2 === 0 ? 'LOCAL' : 'NINGUNO',
      hospitalOrigenId: idx % 2 === 0 ? 'HOSP-MINSA-01' : 'HOSP-ESSALUD-04',
      tipoSangreReq: idx % 2 === 0 ? 'O' : 'AB',
      factorRhReq: idx % 2 === 0 ? '+' : '-',
      cantidadReq: (idx % 4) + 1,
      urgencia: idx % 2 === 0 ? 'ALTA_VITAL' : 'MEDIA',
      unidadesAsignadas: [],
      tiempoRespuestaMatchingMs: 14,
      fallbackJurisdiccionUsado: false,
      fechaHora: `2026-11-24T10:${String(idx % 60).padStart(2, '0')}:00-05:00`,
    };
  });
}

describe('EmergenciasListComponent', () => {
  let mockList: EmergenciaMatchingResponseDTO[] = [];

  const mockEmergenciasService = {
    listarSolicitudes: () => of(mockList),
  };

  const mockAuthService = {
    currentRole: () => 'MEDICO' as const,
  };

  beforeEach(async () => {
    localStorage.removeItem('bloodlink_emergencias_view');
    localStorage.removeItem('bloodlink_emergencias_cols_v1');
    mockList = crearSolicitudesMock(12);

    await TestBed.configureTestingModule({
      imports: [EmergenciasListComponent],
      providers: [
        provideRouter([]),
        { provide: EmergenciasService, useValue: mockEmergenciasService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();
  });

  it('debe filtrar estrictamente por solicitudId y no por nombre de hospital ni grupo sanguíneo', () => {
    const fixture = TestBed.createComponent(EmergenciasListComponent);
    fixture.detectChanges();

    const searchInput = fixture.nativeElement.querySelector('.code-search-input') as HTMLInputElement;

    // Buscar código existente
    searchInput.value = '007';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    let rows = fixture.nativeElement.querySelectorAll('tbody tr.clickable-row') as NodeListOf<HTMLTableRowElement>;
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('SOL-2026-007');

    // Buscar nombre de hospital NO debe coincidir
    searchInput.value = 'Santa Rosa';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    rows = fixture.nativeElement.querySelectorAll('tbody tr.clickable-row');
    expect(rows.length).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('No se encontraron solicitudes con ese código.');

    // Buscar grupo sanguíneo NO debe coincidir
    searchInput.value = 'AB-';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    rows = fixture.nativeElement.querySelectorAll('tbody tr.clickable-row');
    expect(rows.length).toBe(0);
  });

  it('debe paginar respetando filasPorPagina y reiniciar a página 1 al cambiar filtro', () => {
    const fixture = TestBed.createComponent(EmergenciasListComponent);
    fixture.detectChanges();

    // Por defecto muestra 10 de 12
    let rows = fixture.nativeElement.querySelectorAll('tbody tr.clickable-row');
    expect(rows.length).toBe(10);
    expect(fixture.nativeElement.textContent).toContain('1–10 de 12 solicitudes');

    // Navegar a página 2 -> quedan 2 filas
    const comp = fixture.componentInstance as unknown as {
      irAPagina: (p: number) => void;
      cambiarFilasPorPagina: (v: string) => void;
      seleccionarFiltro: (e: string) => void;
    };
    comp.irAPagina(2);
    fixture.detectChanges();

    rows = fixture.nativeElement.querySelectorAll('tbody tr.clickable-row');
    expect(rows.length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('11–12 de 12 solicitudes');

    // Cambiar tamaño a 5 -> vuelve a página 1
    comp.cambiarFilasPorPagina('5');
    fixture.detectChanges();

    rows = fixture.nativeElement.querySelectorAll('tbody tr.clickable-row');
    expect(rows.length).toBe(5);
    expect(fixture.nativeElement.textContent).toContain('1–5 de 12 solicitudes');

    // Ir a página 2 y aplicar filtro -> vuelve a página 1
    comp.irAPagina(2);
    fixture.detectChanges();
    comp.seleccionarFiltro('Reservada');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('1–5 de 6 solicitudes');
  });

  it('debe alternar entre vista Tabla y vista Tarjetas renderizando la estructura correspondiente', () => {
    const fixture = TestBed.createComponent(EmergenciasListComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.emerg-table')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.emerg-cards-grid')).toBeNull();

    const viewBtns = fixture.nativeElement.querySelectorAll('.view-seg-btn') as NodeListOf<HTMLButtonElement>;
    viewBtns[1].click(); // Tarjetas
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.emerg-table')).toBeNull();
    const cards = fixture.nativeElement.querySelectorAll('.emerg-grid-card');
    expect(cards.length).toBe(10);
  });

  it('debe permitir reordenar y redimensionar columnas y restablecerlas al estado inicial', () => {
    const fixture = TestBed.createComponent(EmergenciasListComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.btn-reset-cols')).toBeNull();
    // La última columna no debe renderizar control de redimensionado en el borde derecho
    const resizers = fixture.nativeElement.querySelectorAll('.col-resizer') as NodeListOf<HTMLElement>;
    expect(resizers.length).toBe(5);

    const comp = fixture.componentInstance as unknown as {
      onColDragStart: (e: DragEvent, id: 'codigo' | 'grupo') => void;
      onColDragOver: (e: DragEvent, id: 'codigo' | 'grupo') => void;
      onColDragEnd: () => void;
      onColDrop: (e: DragEvent, id: 'codigo' | 'grupo') => void;
      columnas: () => Array<{ id: string; width: number; minWidth: number }>;
      onResizeStart: (e: PointerEvent, col: { id: string; width: number; minWidth: number }) => void;
    };

    const fakeEvent = { preventDefault: () => {} } as unknown as DragEvent;
    comp.onColDragStart(fakeEvent, 'codigo');
    comp.onColDragOver(fakeEvent, 'grupo');
    fixture.detectChanges();

    let headers = fixture.nativeElement.querySelectorAll('thead th') as NodeListOf<HTMLTableCellElement>;
    expect(headers[0].classList.contains('col-dragging')).toBe(true);
    expect(headers[1].classList.contains('col-drop-th')).toBe(true);
    expect(headers[1].classList.contains('col-drop-after')).toBe(true);

    comp.onColDrop(fakeEvent, 'grupo');
    fixture.detectChanges();

    expect(comp.columnas()[0].id).toBe('grupo');
    expect(comp.columnas()[1].id).toBe('codigo');

    headers = fixture.nativeElement.querySelectorAll('thead th') as NodeListOf<HTMLTableCellElement>;
    expect(headers[0].textContent).toContain('Grupo');
    expect(headers[1].textContent).toContain('Código');
    expect(headers[0].classList.contains('col-dragging')).toBe(false);
    expect(headers[1].classList.contains('col-drop-th')).toBe(false);

    // Simular redimensionado con guía vertical continua
    const colCodigo = comp.columnas()[1];
    comp.onResizeStart(
      { clientX: 100, preventDefault: () => {}, stopPropagation: () => {} } as unknown as PointerEvent,
      colCodigo
    );
    fixture.detectChanges();
    expect(document.body.classList.contains('col-resizing-active')).toBe(true);
    expect(fixture.nativeElement.querySelector('thead th.col-resizing-th')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('tbody td.col-resizing-td')).toBeTruthy();

    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 160 }));
    window.dispatchEvent(new PointerEvent('pointerup'));
    fixture.detectChanges();

    expect(document.body.classList.contains('col-resizing-active')).toBe(false);
    expect(comp.columnas()[1].width).toBe(250);

    // Doble clic en resizer de la columna 'codigo' (ahora índice 1) restablece su ancho individual
    const updatedResizers = fixture.nativeElement.querySelectorAll('.col-resizer') as NodeListOf<HTMLElement>;
    updatedResizers[1].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    fixture.detectChanges();
    expect(comp.columnas()[1].width).toBe(190);

    const resetBtn = fixture.nativeElement.querySelector('.btn-reset-cols') as HTMLButtonElement | null;
    expect(resetBtn).toBeTruthy();
    resetBtn?.click();
    fixture.detectChanges();

    expect(comp.columnas()[0].id).toBe('codigo');
    expect(comp.columnas()[0].width).toBe(190);
    expect(fixture.nativeElement.querySelector('.btn-reset-cols')).toBeNull();
  });
});
