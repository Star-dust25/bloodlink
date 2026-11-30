import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import {
  RegistrarUnidadRequest,
  UnidadSangreResponseDTO,
} from '../../core/models/inventario.model';
import { AuthService } from '../../core/services/auth.service';
import { InventarioService } from '../../core/services/inventario.service';
import { RedBancosMapComponent } from '../../shared/ui/red-bancos-map/red-bancos-map.component';
import { UnidadNuevaComponent } from './unidad-nueva.component';

describe('UnidadNuevaComponent', () => {
  let capturedPayload: RegistrarUnidadRequest | null = null;
  let apiCalls = 0;

  const mockInventarioService = {
    registrarUnidad: (payload: RegistrarUnidadRequest) => {
      apiCalls++;
      capturedPayload = payload;
      const resp: UnidadSangreResponseDTO = {
        unidadId: 'UND-2026-9901',
        codigoBarras: 'BL-ESSALUD04-20269901',
        bancoId: payload.bancoId,
        tipoSangre: payload.tipoSangre,
        factorRh: payload.factorRh,
        volumenMl: payload.volumenMl,
        origen: payload.origen,
        fechaExtraccion: payload.fechaExtraccion,
        fechaCaducidad: '2027-01-10',
        estado: 'Disponible',
        alertaCaducidad: 'VERDE',
        diasRestantes: 42,
      };
      return of(resp);
    },
  };

  const mockAuthService = {
    currentUser: () => ({
      id: 7,
      nombreCompleto: 'Lic. Rosa Valdiviezo',
      email: 'banco@bloodlink.gob.pe',
      rol: 'PERSONAL_BANCO' as const,
      hospitalId: 'HOSP-ESSALUD-04',
    }),
  };

  beforeEach(async () => {
    capturedPayload = null;
    apiCalls = 0;

    await TestBed.configureTestingModule({
      imports: [UnidadNuevaComponent],
      providers: [
        provideRouter([]),
        { provide: InventarioService, useValue: mockInventarioService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();
  });

  it('debe tener cero <select> e <input type="date">, sincronizar mapa y calcular vencimiento +42 días', () => {
    const fixture = TestBed.createComponent(UnidadNuevaComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('select').length).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('input[type="date"]').length).toBe(0);

    // Preselecciona hospital del usuario autenticado (HOSP-ESSALUD-04)
    const comp = fixture.componentInstance as unknown as {
      hospitalId: () => string;
      onFechaChange: (iso: string) => void;
    };
    expect(comp.hospitalId()).toBe('HOSP-ESSALUD-04');

    // Sincronización con RedBancosMapComponent
    const mapDebug = fixture.debugElement.query(By.directive(RedBancosMapComponent));
    const mapComp = mapDebug.componentInstance as RedBancosMapComponent;
    mapComp.hospitalSelected.emit('HOSP-MINSA-02');
    fixture.detectChanges();
    expect(comp.hospitalId()).toBe('HOSP-MINSA-02');

    // Hint reactivo de vencimiento (+42 días)
    const today = new Date();
    const expectedExp = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 42, 12, 0, 0);
    const expectedYear = String(expectedExp.getFullYear());
    const hintText = fixture.nativeElement.querySelector('.unit-exp-hint')?.textContent ?? '';
    expect(hintText).toContain('Vence el');
    expect(hintText).toContain(expectedYear);
    expect(hintText).toContain('(42 días)');
  });

  it('debe validar inline fecha vencida (>42 días) y volumen fuera de rango sin abrir modal', () => {
    const fixture = TestBed.createComponent(UnidadNuevaComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance as unknown as {
      onFechaChange: (iso: string) => void;
      onVolumenInput: (v: string) => void;
      solicitarConfirmacion: () => void;
      modalConfirmarAbierto: () => boolean;
    };

    // Fecha de hace 45 días -> ya vencida (> 42 días)
    const expired = new Date();
    expired.setDate(expired.getDate() - 45);
    const expiredIso = `${expired.getFullYear()}-${String(expired.getMonth() + 1).padStart(2, '0')}-${String(expired.getDate()).padStart(2, '0')}`;
    comp.onFechaChange(expiredIso);
    comp.onVolumenInput('150');
    comp.solicitarConfirmacion();
    fixture.detectChanges();

    expect(comp.modalConfirmarAbierto()).toBe(false);
    expect(apiCalls).toBe(0);

    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('La unidad ya superó los 42 días de vigencia y está vencida.');
    expect(text).toContain('Ingresa un volumen válido entre 200 y 600 mL.');
  });

  it('debe abrir ConfirmModal antes de enviar, registrar unidad al confirmar y ocultar .form-head-row', () => {
    const fixture = TestBed.createComponent(UnidadNuevaComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance as unknown as {
      solicitarConfirmacion: () => void;
      modalConfirmarAbierto: () => boolean;
    };

    // Pulsar Registrar unidad -> abre modal sin llamar aún al servicio
    comp.solicitarConfirmacion();
    fixture.detectChanges();

    expect(apiCalls).toBe(0);
    expect(comp.modalConfirmarAbierto()).toBe(true);
    const modal = fixture.nativeElement.querySelector('.modal-card') as HTMLElement;
    expect(modal).toBeTruthy();
    expect(modal.textContent).toContain('¿Registrar esta unidad?');

    // Confirmar en el modal -> dispara POST y pasa a estado completado centrado
    const confirmBtn = modal.querySelector('.modal-btn-leave') as HTMLButtonElement;
    confirmBtn.click();
    fixture.detectChanges();

    expect(apiCalls).toBe(1);
    expect(capturedPayload?.bancoId).toBe('HOSP-ESSALUD-04');
    expect(capturedPayload?.volumenMl).toBe(450);

    // Cabecera .form-head-row oculta y tarjeta centrada "Unidad registrada" visible
    expect(fixture.nativeElement.querySelector('.form-head-row')).toBeNull();
    const successCard = fixture.nativeElement.querySelector('.conflict-card-clean') as HTMLElement;
    expect(successCard).toBeTruthy();
    expect(successCard.textContent).toContain('Unidad registrada');
    expect(successCard.textContent).toContain('BL-ESSALUD04-20269901');
  });
});
