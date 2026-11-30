import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { DonanteResponseDTO } from '../../core/models/donante.model';
import { DonantesService } from '../../core/services/donantes.service';
import { DonantesListComponent } from './donantes-list.component';

function crearDonantesMock(total: number): DonanteResponseDTO[] {
  return Array.from({ length: total }, (_, idx) => {
    const num = String(idx + 1).padStart(4, '0');
    return {
      donanteId: `DON-2026-${num}`,
      dni: `****${1000 + idx}`,
      nombreCompleto: idx === 0 ? 'MARIA FERNANDA QUISPE ROJAS' : `DONANTE DE PRUEBA ${idx + 1}`,
      celular: `+519****56${String(10 + idx).padStart(2, '0')}`,
      correo: `donante${idx + 1}@ciudadano.pe`,
      tipoSangre: idx % 2 === 0 ? 'O' : 'AB',
      factorRh: idx % 3 === 0 ? '-' : '+',
      bancoPreferidoId: idx % 2 === 0 ? 'HOSP-MINSA-01' : 'CLIN-PRIV-01',
      validadoReniec: true,
      habilitadoConvocatorias: idx !== total - 1,
      fechaRegistro: '2026-11-20T10:00:00-05:00',
    };
  });
}

describe('DonantesListComponent', () => {
  let mockList: DonanteResponseDTO[] = [];
  let deletedIds: string[] = [];

  const mockDonantesService = {
    listarDonantes: () => of(mockList),
    darDeBaja: (donanteId: string) => {
      deletedIds.push(donanteId);
      mockList = mockList.map((d) =>
        d.donanteId === donanteId ? { ...d, habilitadoConvocatorias: false } : d
      );
      return of({ mensaje: 'Donante dado de baja exitosamente', donanteId });
    },
  };

  beforeEach(async () => {
    localStorage.removeItem('bloodlink_donantes_view');
    localStorage.removeItem('bloodlink_donantes_cols_v1');
    localStorage.removeItem('bloodlink_donantes_cols_v2');
    localStorage.removeItem('bloodlink_donantes_cols_v3');
    mockList = crearDonantesMock(12);
    deletedIds = [];

    await TestBed.configureTestingModule({
      imports: [DonantesListComponent],
      providers: [{ provide: DonantesService, useValue: mockDonantesService }],
    }).compileComponents();
  });

  it('debe ocultar "Registrar nuevo donante", cero <select>, nombres Title Case y hospitales humanos', () => {
    const fixture = TestBed.createComponent(DonantesListComponent);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Donantes voluntarios');
    expect(text).not.toContain('Registrar nuevo donante');
    expect(fixture.nativeElement.querySelectorAll('select').length).toBe(0);

    expect(text).toContain('Maria Fernanda Quispe Rojas');
    expect(text).not.toContain('MARIA FERNANDA QUISPE ROJAS');
    expect(text).toContain('Hospital Santa Rosa');
    expect(text).not.toContain('HOSP-MINSA-01');
  });

  it('debe buscar por código/nombre/correo, filtrar por píldoras, paginar y alternar a Tarjetas', () => {
    const fixture = TestBed.createComponent(DonantesListComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(10);
    expect(fixture.nativeElement.textContent).toContain('1–10 de 12 donantes');

    // Cambiar tamaño de página a 5
    fixture.componentInstance.cambiarFilasPorPagina('5');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(5);
    expect(fixture.nativeElement.textContent).toContain('1–5 de 12 donantes');

    // Buscar por nombre en minúsculas
    const searchInput = fixture.nativeElement.querySelector('.code-search-input') as HTMLInputElement;
    searchInput.value = 'quispe';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('DON-2026-0001');

    // Limpiar búsqueda y filtrar por Rh '-'
    (fixture.nativeElement.querySelector('.code-search-clear') as HTMLButtonElement).click();
    fixture.detectChanges();
    fixture.componentInstance.seleccionarRh('-');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('de 4 donantes');

    // Volver a Todos y alternar a vista Tarjetas
    fixture.componentInstance.seleccionarRh('');
    fixture.detectChanges();
    const viewBtns = fixture.nativeElement.querySelectorAll('.emerg-toolbar-utils .view-seg-btn') as NodeListOf<HTMLButtonElement>;
    viewBtns[1].click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.emerg-table')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.donante-grid-card').length).toBe(5);
  });

  it('debe soportar Drag & Drop, redimensionado (5 resizers) y restablecimiento de columnas', () => {
    const fixture = TestBed.createComponent(DonantesListComponent);
    fixture.detectChanges();

    // 6 columnas movibles -> 5 tiradores .col-resizer (excluyendo la 6ta columna de datos y la fija de acción)
    expect(fixture.nativeElement.querySelector('.btn-reset-cols')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.col-resizer').length).toBe(5);

    const comp = fixture.componentInstance as unknown as {
      columnas: () => Array<{ id: 'codigo' | 'donante'; width: number; minWidth: number }>;
      onColDragStart: (e: DragEvent, id: 'codigo' | 'donante') => void;
      onColDragOver: (e: DragEvent, id: 'codigo' | 'donante') => void;
      onColDrop: (e: DragEvent, id: 'codigo' | 'donante') => void;
      onResizeStart: (e: PointerEvent, col: { id: 'codigo' | 'donante'; width: number; minWidth: number }) => void;
    };

    const fakeDrag = { preventDefault: () => {} } as unknown as DragEvent;
    comp.onColDragStart(fakeDrag, 'codigo');
    comp.onColDragOver(fakeDrag, 'donante');
    fixture.detectChanges();

    const headers = fixture.nativeElement.querySelectorAll('thead th') as NodeListOf<HTMLTableCellElement>;
    expect(headers[0].classList.contains('col-dragging')).toBe(true);
    expect(headers[1].classList.contains('col-drop-th')).toBe(true);
    expect(headers[1].classList.contains('col-drop-after')).toBe(true);

    comp.onColDrop(fakeDrag, 'donante');
    fixture.detectChanges();

    expect(comp.columnas()[0].id).toBe('donante');
    expect(comp.columnas()[1].id).toBe('codigo');

    // Simular resize de 'codigo' (ahora índice 1)
    const colCodigo = comp.columnas()[1];
    comp.onResizeStart(
      { clientX: 100, preventDefault: () => {}, stopPropagation: () => {} } as unknown as PointerEvent,
      colCodigo as { id: 'codigo'; width: number; minWidth: number }
    );
    fixture.detectChanges();
    expect(document.body.classList.contains('col-resizing-active')).toBe(true);

    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 145 }));
    window.dispatchEvent(new PointerEvent('pointerup'));
    fixture.detectChanges();

    expect(document.body.classList.contains('col-resizing-active')).toBe(false);
    expect(comp.columnas()[1].width).toBe(223);

    // Doble clic restablece ancho individual
    const resizers = fixture.nativeElement.querySelectorAll('.col-resizer') as NodeListOf<HTMLElement>;
    resizers[1].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    fixture.detectChanges();
    expect(comp.columnas()[1].width).toBe(178);

    // Restablecer columnas vuelve al orden inicial
    (fixture.nativeElement.querySelector('.btn-reset-cols') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(comp.columnas()[0].id).toBe('codigo');
    expect(fixture.nativeElement.querySelector('.btn-reset-cols')).toBeNull();
  });

  it('debe abrir el menú contextual de 3 puntos y completar el flujo "Dar de baja" en modales', () => {
    const fixture = TestBed.createComponent(DonantesListComponent);
    fixture.detectChanges();

    // Inicialmente no hay botones visibles "Dar de baja" ni menú abierto; solo disparadores de 3 puntos
    expect(fixture.nativeElement.querySelector('.row-context-menu')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Dar de baja');

    const menuTrigger = fixture.nativeElement.querySelector('.row-menu-trigger') as HTMLButtonElement;
    expect(menuTrigger).toBeTruthy();

    // Abrir menú contextual
    menuTrigger.click();
    fixture.detectChanges();

    let menu = fixture.nativeElement.querySelector('.row-context-menu') as HTMLElement | null;
    expect(menu).toBeTruthy();
    expect(menu?.textContent).toContain('Dar de baja');

    // Escape cierra el menú
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.row-context-menu')).toBeNull();

    // Reabrir y hacer clic fuera también cierra el menú
    menuTrigger.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.row-context-menu')).toBeTruthy();
    document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.row-context-menu')).toBeNull();

    // Reabrir y elegir "Dar de baja" -> cierra menú y abre ConfirmModal
    menuTrigger.click();
    fixture.detectChanges();
    menu = fixture.nativeElement.querySelector('.row-context-menu') as HTMLElement;
    const bajaItem = menu.querySelector('button[role="menuitem"]') as HTMLButtonElement;
    bajaItem.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.row-context-menu')).toBeNull();
    expect(deletedIds.length).toBe(0);
    const confirmCard = fixture.nativeElement.querySelector('.modal-card') as HTMLElement;
    expect(confirmCard).toBeTruthy();
    expect(confirmCard.textContent).toContain('¿Dar de baja a este donante?');
    expect(confirmCard.textContent).toContain('Maria Fernanda Quispe Rojas');

    const confirmAction = confirmCard.querySelector('.modal-btn-leave') as HTMLButtonElement;
    confirmAction.click();
    fixture.detectChanges();

    expect(deletedIds).toEqual(['DON-2026-0001']);
    expect(fixture.nativeElement.querySelector('.modal-card')).toBeNull();

    const successCard = fixture.nativeElement.querySelector('.success-modal-card') as HTMLElement;
    expect(successCard).toBeTruthy();
    expect(successCard.textContent).toContain('Donante dado de baja');
    expect(successCard.textContent).toContain('Maria Fernanda Quispe Rojas');
  });
});
