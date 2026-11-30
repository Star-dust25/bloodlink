import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CrearEmergenciaRequest } from '../../core/models/emergencia.model';
import { AuthService } from '../../core/services/auth.service';
import { EmergenciasService } from '../../core/services/emergencias.service';
import { RedBancosMapComponent } from '../../shared/ui/red-bancos-map/red-bancos-map.component';
import { EmergenciaNuevaComponent } from './emergencia-nueva.component';

describe('EmergenciaNuevaComponent (CUN-001 / CP-02 / 409 Conflict)', () => {
  let capturedPayload: CrearEmergenciaRequest | null = null;
  let mockResponseMode: 'conflict' | 'success' = 'conflict';

  const mockEmergenciasService = {
    crearSolicitudYMatching: (payload: CrearEmergenciaRequest) => {
      capturedPayload = payload;
      if (mockResponseMode === 'success') {
        return of({
          solicitudId: 'SOL-2026-OK01',
          estadoSolicitud: 'Reservada',
          origenAsignacion: 'LOCAL',
          unidadesAsignadas: [],
          tiempoRespuestaMatchingMs: 12,
          fallbackJurisdiccionUsado: false,
          fechaHora: '2026-11-24T12:00:00Z',
        });
      }
      return throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: {
              solicitudId: 'SOL-2026-CONFLICT1',
              estadoSolicitud: 'En Espera de Donantes',
              mensaje: 'Stock no disponible en red',
              sugerirConvocatoriaDonantes: true,
              tiempoRespuestaMatchingMs: 18,
              fechaHora: '2026-11-22T20:00:00Z',
            },
          })
      );
    },
  };

  const mockAuthService = {
    currentUser: () => ({
      id: 12,
      nombreCompleto: 'Dr. Carlos Mendoza',
      email: 'medico@bloodlink.gob.pe',
      rol: 'MEDICO',
      hospitalId: 'HOSP-MINSA-01',
    }),
  };

  beforeEach(async () => {
    capturedPayload = null;
    mockResponseMode = 'conflict';
    await TestBed.configureTestingModule({
      imports: [EmergenciaNuevaComponent],
      providers: [
        provideRouter([]),
        { provide: EmergenciasService, useValue: mockEmergenciasService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();
  });

  it('debe capturar respuesta 409 Conflict y activar vista limpia sin stock', () => {
    const fixture = TestBed.createComponent(EmergenciaNuevaComponent);
    const comp = fixture.componentInstance as unknown as {
      ejecutarMatching: () => void;
      conflictoSinStock: () => { solicitudId: string; sugerirConvocatoriaDonantes: boolean } | null;
    };

    comp.ejecutarMatching();
    fixture.detectChanges();

    expect(comp.conflictoSinStock()?.solicitudId).toBe('SOL-2026-CONFLICT1');
    expect(comp.conflictoSinStock()?.sugerirConvocatoriaDonantes).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Sin stock disponible en la red');
  });

  it('debe abrir el modal con resumen al pulsar Buscar y reservar unidades y enviar solo tras confirmar', () => {
    mockResponseMode = 'success';
    const fixture = TestBed.createComponent(EmergenciaNuevaComponent);
    const router = TestBed.inject(Router);
    let navigatedTarget: unknown = null;
    router.navigate = (commands) => {
      navigatedTarget = commands;
      return Promise.resolve(true);
    };

    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll('.hosp-option-card') as NodeListOf<HTMLButtonElement>;
    expect(cards.length).toBe(4);
    cards[1].click(); // HOSP-ESSALUD-04
    fixture.detectChanges();

    const submitBtn = fixture.nativeElement.querySelector('.submit-yellow-full') as HTMLButtonElement;
    submitBtn.click();
    fixture.detectChanges();

    expect(capturedPayload).toBeNull();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(dialog).toBeTruthy();
    expect(dialog?.textContent).toContain('¿Confirmar solicitud de unidades?');
    expect(dialog?.textContent).toContain('Solicitarás 2 unidades O+ (Emergencia vital) para Hospital Cayetano Heredia.');

    const reviewBtn = fixture.nativeElement.querySelector('.modal-btn-stay') as HTMLButtonElement;
    reviewBtn.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(capturedPayload).toBeNull();

    submitBtn.click();
    fixture.detectChanges();
    const confirmBtn = fixture.nativeElement.querySelector('.modal-btn-leave') as HTMLButtonElement;
    confirmBtn.click();
    fixture.detectChanges();

    expect(capturedPayload).toEqual({
      hospitalOrigenId: 'HOSP-ESSALUD-04',
      coordenadasOrigen: '-5.18673,-80.62260',
      medicoId: 12,
      tipoSangreReq: 'O',
      factorRhReq: '+',
      cantidadReq: 2,
      urgencia: 'ALTA_VITAL',
      simularFalloMapas: false,
    });
    expect(navigatedTarget).toEqual(['/emergencias', 'SOL-2026-OK01']);
  });

  it('debe sincronizar el hospital seleccionado desde el mapa con las tarjetas y el payload', () => {
    mockResponseMode = 'success';
    const fixture = TestBed.createComponent(EmergenciaNuevaComponent);
    const router = TestBed.inject(Router);
    router.navigate = () => Promise.resolve(true);

    fixture.detectChanges();

    const mapDebug = fixture.debugElement.query(By.directive(RedBancosMapComponent));
    expect(mapDebug).toBeTruthy();
    const mapComp = mapDebug.componentInstance as RedBancosMapComponent;
    mapComp.hospitalSelected.emit('HOSP-MINSA-02');
    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll('.hosp-option-card') as NodeListOf<HTMLButtonElement>;
    expect(cards[2].classList.contains('selected')).toBe(true);

    const comp = fixture.componentInstance as unknown as {
      ejecutarMatching: () => void;
    };
    comp.ejecutarMatching();

    expect(capturedPayload?.hospitalOrigenId).toBe('HOSP-MINSA-02');
    expect(capturedPayload?.coordenadasOrigen).toBe('-4.90639,-80.72528');
  });

  it('debe mostrar error inline y no abrir el modal si la cantidad es inválida', () => {
    const fixture = TestBed.createComponent(EmergenciaNuevaComponent);
    const comp = fixture.componentInstance as unknown as {
      onCantidadInput: (raw: string) => void;
      solicitarConfirmacion: () => void;
      errorCantidad: () => string;
    };

    fixture.detectChanges();
    comp.onCantidadInput('0');
    comp.solicitarConfirmacion();
    fixture.detectChanges();

    expect(capturedPayload).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(comp.errorCantidad()).toBe('Ingresa una cantidad válida (mínimo 1 unidad).');
  });
});
