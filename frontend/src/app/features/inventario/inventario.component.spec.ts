import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { RolUsuario } from '../../core/models/auth.model';
import {
  StockRedResponseDTO,
  UnidadSangreResponseDTO,
} from '../../core/models/inventario.model';
import { AuthService } from '../../core/services/auth.service';
import { InventarioService } from '../../core/services/inventario.service';
import { InventarioListComponent } from './inventario-list.component';

function crearStockRedMock(): StockRedResponseDTO {
  return {
    tipoSangre: 'TODOS',
    factorRh: 'TODOS',
    stockGlobalDisponible: 23,
    nivelAbastecimiento: 'ESTABLE',
    consultadoEn: '2026-11-24T12:00:00-05:00',
    bancos: [
      {
        bancoId: 'HOSP-MINSA-01',
        nombre: 'Hospital de la Amistad Perú-Corea Santa Rosa II-2',
        tipoInstitucion: 'MINSA',
        coordenadas: '-5.18377,-80.66561',
        jurisdiccion: 'Piura Oeste',
        esLegacySoap: false,
        unidadesDisponibles: 9,
        proximasACaducar7Dias: 2,
      },
      {
        bancoId: 'HOSP-ESSALUD-04',
        nombre: 'Hospital Regional José Cayetano Heredia',
        tipoInstitucion: 'EsSalud',
        coordenadas: '-5.18673,-80.62260',
        jurisdiccion: 'Castilla',
        esLegacySoap: true,
        unidadesDisponibles: 6,
        proximasACaducar7Dias: 0,
      },
      {
        bancoId: 'HOSP-MINSA-02',
        nombre: 'Hospital de Apoyo II-2 Sullana',
        tipoInstitucion: 'MINSA',
        coordenadas: '-4.90639,-80.72528',
        jurisdiccion: 'Sullana',
        esLegacySoap: false,
        unidadesDisponibles: 5,
        proximasACaducar7Dias: 1,
      },
      {
        bancoId: 'CLIN-PRIV-01',
        nombre: 'Clínica Miraflores (Auna Piura)',
        tipoInstitucion: 'Privada',
        coordenadas: '-5.19435,-80.62269',
        jurisdiccion: 'Castilla',
        esLegacySoap: false,
        unidadesDisponibles: 3,
        proximasACaducar7Dias: 0,
      },
    ],
  };
}

function crearUnidadesMock(total: number): UnidadSangreResponseDTO[] {
  return Array.from({ length: total }, (_, idx) => {
    const num = String(idx + 1).padStart(4, '0');
    return {
      unidadId: `UND-2026-${num}`,
      codigoBarras: `BL-MINSA01-2026${num}`,
      bancoId: idx % 2 === 0 ? 'HOSP-MINSA-01' : 'HOSP-ESSALUD-04',
      tipoSangre: idx % 2 === 0 ? 'O' : 'A',
      factorRh: idx % 3 === 0 ? '-' : '+',
      volumenMl: 450,
      origen: 'DONACION_VOLUNTARIA',
      fechaExtraccion: '2026-11-01',
      fechaCaducidad: '2026-12-13',
      estado: idx % 4 === 0 ? 'Reservada' : 'Disponible',
      alertaCaducidad: idx === 0 ? 'AMARILLO' : 'VERDE',
      diasRestantes: idx === 0 ? 5 : 19,
    };
  });
}

describe('InventarioListComponent', () => {
  const roleSignal = signal<RolUsuario>('PERSONAL_BANCO');
  let mockStock: StockRedResponseDTO;
  let mockUnidades: UnidadSangreResponseDTO[];

  const mockInventarioService = {
    consultarStockRed: () => of(mockStock),
    listarUnidades: () => of(mockUnidades),
  };

  const mockAuthService = {
    currentRole: () => roleSignal(),
    hasRole: (roles: readonly RolUsuario[]) => roles.includes(roleSignal()),
  };

  beforeEach(async () => {
    localStorage.removeItem('bloodlink_inv_view_v1');
    localStorage.removeItem('bloodlink_inv_hosp_cols_v1');
    localStorage.removeItem('bloodlink_inv_bolsas_cols_v1');
    roleSignal.set('PERSONAL_BANCO');
    mockStock = crearStockRedMock();
    mockUnidades = crearUnidadesMock(14);

    await TestBed.configureTestingModule({
      imports: [InventarioListComponent],
      providers: [
        provideRouter([]),
        { provide: InventarioService, useValue: mockInventarioService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();
  });

  it('debe mostrar "Registrar unidad" solo a PERSONAL_BANCO y controlar la navegación al historial por rol', () => {
    const router = TestBed.inject(Router);
    let navigatedTo: unknown[] | null = null;
    router.navigate = ((commands: unknown[]) => {
      navigatedTo = commands;
      return Promise.resolve(true);
    }) as typeof router.navigate;

    const fixture = TestBed.createComponent(InventarioListComponent);
    fixture.detectChanges();

    // PERSONAL_BANCO ve el botón "Registrar unidad"
    let registerLink = fixture.nativeElement.querySelector('a[href="/inventario/nueva"]');
    expect(registerLink).toBeTruthy();
    expect(registerLink.textContent).toContain('Registrar unidad');

    // MEDICO NO ve "Registrar unidad"
    roleSignal.set('MEDICO');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/inventario/nueva"]')).toBeNull();

    // COORDINADOR NO ve "Registrar unidad"
    roleSignal.set('COORDINADOR');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/inventario/nueva"]')).toBeNull();

    // Cambiar a pestaña Bolsas registradas: COORDINADOR puede abrir historial
    const tabs = fixture.nativeElement.querySelectorAll('.inv-tab-row [role="tab"]') as NodeListOf<HTMLButtonElement>;
    tabs[1].click();
    fixture.detectChanges();

    const firstRow = fixture.nativeElement.querySelector('tbody tr') as HTMLTableRowElement;
    expect(firstRow.classList.contains('clickable-row')).toBe(true);
    firstRow.click();
    expect(navigatedTo).toEqual(['/trazabilidad', 'UND-2026-0001']);

    // MEDICO es solo lectura (sin navegación al hacer clic en fila de bolsa)
    navigatedTo = null;
    roleSignal.set('MEDICO');
    fixture.detectChanges();
    const rowMedico = fixture.nativeElement.querySelector('tbody tr') as HTMLTableRowElement;
    expect(rowMedico.classList.contains('clickable-row')).toBe(false);
    rowMedico.click();
    expect(navigatedTo).toBeNull();
  });

  it('debe filtrar estrictamente por código de bolsa y no tener ningún <select> nativo en el DOM', () => {
    const fixture = TestBed.createComponent(InventarioListComponent);
    fixture.detectChanges();

    // Tab 1: sin <select> nativos ni IDs técnicos crudos en celdas
    expect(fixture.nativeElement.querySelectorAll('select').length).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('Hospital Santa Rosa');
    expect(fixture.nativeElement.textContent).not.toContain('HOSP-MINSA-01');

    // Cambiar a Tab 2 (Bolsas registradas)
    const tabs = fixture.nativeElement.querySelectorAll('.inv-tab-row [role="tab"]') as NodeListOf<HTMLButtonElement>;
    tabs[1].click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('select').length).toBe(0);

    const searchInput = fixture.nativeElement.querySelector('.code-search-input') as HTMLInputElement;
    expect(searchInput).toBeTruthy();

    // Coincide por código de bolsa (con espacios e insensible a mayúsculas)
    searchInput.value = '  minsa01-20260008 ';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    let rows = fixture.nativeElement.querySelectorAll('tbody tr.clickable-row') as NodeListOf<HTMLTableRowElement>;
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('BL-MINSA01-20260008');

    // Buscar nombre de hospital NO debe coincidir
    searchInput.value = 'Santa Rosa';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    rows = fixture.nativeElement.querySelectorAll('tbody tr.clickable-row');
    expect(rows.length).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('No se encontraron bolsas con ese código.');

    // Limpiar y verificar que regresa el listado
    const clearBtn = fixture.nativeElement.querySelector('.code-search-clear') as HTMLButtonElement;
    clearBtn.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tbody tr.clickable-row').length).toBe(10);
  });

  it('debe alternar Tabla/Tarjetas y paginar cambiando tamaño de página en Bolsas registradas', () => {
    const fixture = TestBed.createComponent(InventarioListComponent);
    fixture.detectChanges();

    const tabs = fixture.nativeElement.querySelectorAll('.inv-tab-row [role="tab"]') as NodeListOf<HTMLButtonElement>;
    tabs[1].click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('tbody tr.clickable-row').length).toBe(10);
    expect(fixture.nativeElement.textContent).toContain('1–10 de 14 bolsas');

    // Cambiar tamaño de página a 5 con el selector custom de paginación
    const comp = fixture.componentInstance;
    comp.cambiarBolsasFilasPorPagina('5');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('tbody tr.clickable-row').length).toBe(5);
    expect(fixture.nativeElement.textContent).toContain('1–5 de 14 bolsas');

    // Avanzar a página 2
    const pageButtons = fixture.nativeElement.querySelectorAll('.page-nav .page-btn') as NodeListOf<HTMLButtonElement>;
    pageButtons[2].click(); // página "2"
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('6–10 de 14 bolsas');

    // Cambiar a vista Tarjetas
    const viewBtns = fixture.nativeElement.querySelectorAll('.emerg-toolbar-utils .view-seg-btn') as NodeListOf<HTMLButtonElement>;
    viewBtns[1].click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.emerg-table')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.inv-cards-grid .emerg-grid-card').length).toBe(5);
  });

  it('debe permitir reordenar y redimensionar columnas con feedback visual y restablecimiento', () => {
    const fixture = TestBed.createComponent(InventarioListComponent);
    fixture.detectChanges();

    // 5 columnas -> 4 tiradores .col-resizer (sin borde derecho en la última columna)
    expect(fixture.nativeElement.querySelector('.btn-reset-cols')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.col-resizer').length).toBe(4);

    const comp = fixture.componentInstance as unknown as {
      hospColumnas: () => Array<{ id: 'establecimiento' | 'sector' | 'zona' | 'disponibles' | 'porVencer'; width: number; minWidth: number }>;
      onHospDragStart: (e: DragEvent, id: 'establecimiento' | 'sector') => void;
      onHospDragOver: (e: DragEvent, id: 'establecimiento' | 'sector') => void;
      onHospDrop: (e: DragEvent, id: 'establecimiento' | 'sector') => void;
      onHospResizeStart: (e: PointerEvent, col: { id: 'establecimiento' | 'sector'; width: number; minWidth: number }) => void;
    };

    const fakeDrag = { preventDefault: () => {} } as unknown as DragEvent;
    comp.onHospDragStart(fakeDrag, 'establecimiento');
    comp.onHospDragOver(fakeDrag, 'sector');
    fixture.detectChanges();

    let headers = fixture.nativeElement.querySelectorAll('thead th') as NodeListOf<HTMLTableCellElement>;
    expect(headers[0].classList.contains('col-dragging')).toBe(true);
    expect(headers[1].classList.contains('col-drop-th')).toBe(true);
    expect(headers[1].classList.contains('col-drop-after')).toBe(true);

    comp.onHospDrop(fakeDrag, 'sector');
    fixture.detectChanges();

    expect(comp.hospColumnas()[0].id).toBe('sector');
    expect(comp.hospColumnas()[1].id).toBe('establecimiento');

    // Simular resize + guía vertical continua
    const colEst = comp.hospColumnas()[1];
    comp.onHospResizeStart(
      { clientX: 100, preventDefault: () => {}, stopPropagation: () => {} } as unknown as PointerEvent,
      colEst as { id: 'establecimiento'; width: number; minWidth: number }
    );
    fixture.detectChanges();

    expect(document.body.classList.contains('col-resizing-active')).toBe(true);
    expect(fixture.nativeElement.querySelector('thead th.col-resizing-th')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('tbody td.col-resizing-td')).toBeTruthy();

    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 140 }));
    window.dispatchEvent(new PointerEvent('pointerup'));
    fixture.detectChanges();

    expect(document.body.classList.contains('col-resizing-active')).toBe(false);
    expect(comp.hospColumnas()[1].width).toBe(320);

    // Doble clic en el tirador restablece el ancho individual a 280
    const resizers = fixture.nativeElement.querySelectorAll('.col-resizer') as NodeListOf<HTMLElement>;
    resizers[1].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    fixture.detectChanges();
    expect(comp.hospColumnas()[1].width).toBe(280);

    // Restablecer columnas devuelve el orden original y oculta el botón
    const resetBtn = fixture.nativeElement.querySelector('.btn-reset-cols') as HTMLButtonElement | null;
    expect(resetBtn).toBeTruthy();
    resetBtn?.click();
    fixture.detectChanges();

    expect(comp.hospColumnas()[0].id).toBe('establecimiento');
    expect(fixture.nativeElement.querySelector('.btn-reset-cols')).toBeNull();
  });
});
