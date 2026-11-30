import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { of, throwError } from 'rxjs';
import { UnidadSangreResponseDTO } from '../../core/models/inventario.model';
import { TrazabilidadUnidadReporte } from '../../core/models/reporte.model';
import { InventarioService } from '../../core/services/inventario.service';
import { ReportesService } from '../../core/services/reportes.service';
import { TrazabilidadComponent } from './trazabilidad.component';

function crearReporteMock(unidadId = 'UND-2026-0401'): TrazabilidadUnidadReporte {
  return {
    unidadId,
    codigoBarras: 'BL-ESSALUD04-20260401',
    bancoId: 'HOSP-ESSALUD-04',
    bancoNombre: 'Hospital Regional José Cayetano Heredia',
    tipoSangre: 'O',
    factorRh: '+',
    volumenMl: 450,
    origen: 'DONACION_VOLUNTARIA',
    fechaExtraccion: '2026-11-10',
    fechaCaducidad: '2026-12-22',
    estadoActual: 'Reservada',
    generadoEn: '2026-11-29T18:00:00-05:00',
    historial: [
      {
        id: 1,
        entidad: 'UnidadSangre',
        entidadId: unidadId,
        accion: 'REGISTRO_INICIAL',
        estadoAnterior: 'NINGUNO',
        estadoNuevo: 'Disponible',
        usuarioId: 'SYSTEM_SEED',
        detalle: 'Ingreso inicial en banco HOSP-ESSALUD-04 (O+)',
        timestamp: '2026-11-10T09:15:22.574514-05:00',
      },
      {
        id: 2,
        entidad: 'UnidadSangre',
        entidadId: unidadId,
        accion: 'RESERVA_AUTOMATICA_MATCHING',
        estadoAnterior: 'Disponible',
        estadoNuevo: 'Reservada',
        usuarioId: '12',
        detalle: 'Bloqueo atómico FOR UPDATE SKIP LOCKED en HOSP-ESSALUD-04 para SOL-2026-023E7476',
        timestamp: '2026-11-23T11:42:05.123456-05:00',
      },
      {
        id: 3,
        entidad: 'UnidadSangre',
        entidadId: unidadId,
        accion: 'RESERVA_SOAP_LEGACY',
        estadoAnterior: 'Disponible',
        estadoNuevo: 'Reservada',
        usuarioId: '12',
        detalle: 'Reserva vía ServicioBloodLinkSOAP en HOSP-ESSALUD-04',
        timestamp: '2026-11-23T11:45:00-05:00',
      },
    ],
  };
}

describe('TrazabilidadComponent', () => {
  let queriedIds: string[] = [];
  let downloadRequests: Array<{ unidadId: string; format: 'pdf' | 'csv' }> = [];
  let failDownload = false;

  const mockUnidades: UnidadSangreResponseDTO[] = [
    {
      unidadId: 'UND-2026-0401',
      codigoBarras: 'BL-ESSALUD04-20260401',
      bancoId: 'HOSP-ESSALUD-04',
      tipoSangre: 'O',
      factorRh: '+',
      volumenMl: 450,
      origen: 'DONACION_VOLUNTARIA',
      fechaExtraccion: '2026-11-10',
      fechaCaducidad: '2026-12-22',
      estado: 'Reservada',
      alertaCaducidad: 'VERDE',
      diasRestantes: 23,
    },
    {
      unidadId: 'UND-2026-0999',
      codigoBarras: 'BL-MINSA01-20260999',
      bancoId: 'HOSP-MINSA-01',
      tipoSangre: 'A',
      factorRh: '-',
      volumenMl: 450,
      origen: 'DONACION_VOLUNTARIA',
      fechaExtraccion: '2026-11-12',
      fechaCaducidad: '2026-12-24',
      estado: 'Disponible',
      alertaCaducidad: 'VERDE',
      diasRestantes: 25,
    },
  ];

  const mockReportesService = {
    obtenerTrazabilidadJSON: (unidadId: string) => {
      queriedIds.push(unidadId);
      return of(crearReporteMock(unidadId));
    },
    descargarTrazabilidadRespuesta: (unidadId: string, format: 'pdf' | 'csv') => {
      downloadRequests.push({ unidadId, format });
      if (failDownload) {
        return throwError(() => ({ status: 500, error: { mensaje: 'Error exportando' } }));
      }
      if (format === 'pdf') {
        const pdfBlob = new Blob(['%PDF-1.4 mock content'], { type: 'application/pdf' });
        return of(
          new HttpResponse({
            body: pdfBlob,
            headers: new HttpHeaders({
              'Content-Disposition': `attachment; filename=trazabilidad_${unidadId}.pdf`,
            }),
          })
        );
      }
      const csvBlob = new Blob(['Unidad,Etiqueta\nUND-2026-0401,BL-ESSALUD04-20260401\n'], {
        type: 'text/csv;charset=utf-8',
      });
      return of(
        new HttpResponse({
          body: csvBlob,
          headers: new HttpHeaders({
            'Content-Disposition': `attachment; filename=trazabilidad_${unidadId}.csv`,
          }),
        })
      );
    },
  };

  const mockInventarioService = {
    listarUnidades: () => of(mockUnidades),
  };

  beforeEach(async () => {
    queriedIds = [];
    downloadRequests = [];
    failDownload = false;

    await TestBed.configureTestingModule({
      imports: [TrazabilidadComponent],
      providers: [
        provideRouter(
          [
            { path: 'trazabilidad', component: TrazabilidadComponent },
            { path: 'trazabilidad/:unidadId', component: TrazabilidadComponent },
            { path: 'emergencias/:solicitudId', component: TrazabilidadComponent },
          ],
          withComponentInputBinding()
        ),
        { provide: ReportesService, useValue: mockReportesService },
        { provide: InventarioService, useValue: mockInventarioService },
      ],
    }).compileComponents();
  });

  it('debe humanizar fechas, transiciones, detalles SQL/SOAP y mostrar enlace hacia /emergencias/SOL-...', () => {
    const fixture = TestBed.createComponent(TrazabilidadComponent);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent ?? '';

    expect(text).toContain('Hospital Cayetano Heredia');
    expect(text).toContain('10 nov 2026');
    expect(text).toContain('22 dic 2026');
    expect(text).toContain('Registrada como Disponible');
    expect(text).toContain('Disponible a Reservada');
    expect(text).toContain('Reserva automática de stock en Hospital Cayetano Heredia');
    expect(text).toContain('Reserva coordinada desde la red regional en Hospital Cayetano Heredia');

    // Cero jerga SQL/SOAP, IDs crudos ni timestamps con microsegundos
    expect(text).not.toContain('FOR UPDATE SKIP LOCKED');
    expect(text).not.toContain('ServicioBloodLinkSOAP');
    expect(text).not.toContain('De NINGUNO a');
    expect(text).not.toContain('HOSP-ESSALUD-04');
    expect(text).not.toContain('.574514');

    // Enlace clicable a la solicitud de emergencia
    const solLink = fixture.nativeElement.querySelector('a.traza-sol-link') as HTMLAnchorElement | null;
    expect(solLink).toBeTruthy();
    expect(solLink?.getAttribute('href')).toBe('/emergencias/SOL-2026-023E7476');
    expect(solLink?.textContent).toContain('Ver solicitud SOL-2026-023E7476');
  });

  it('debe resolver un código de barras BL-... al unidadId correspondiente al consultar', () => {
    const fixture = TestBed.createComponent(TrazabilidadComponent);
    fixture.detectChanges();

    queriedIds = [];
    const input = fixture.nativeElement.querySelector('.traza-search-input') as HTMLInputElement;
    input.value = 'bl-minsa01-20260999';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector('form.traza-search-row') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(queriedIds).toEqual(['UND-2026-0999']);
  });

  it('debe descargar PDF y Excel (CSV) con manejo de errores inline', async () => {
    const fixture = TestBed.createComponent(TrazabilidadComponent);
    fixture.detectChanges();

    const pdfBtn = fixture.nativeElement.querySelector('.btn-traza-pdf') as HTMLButtonElement;
    const csvBtn = fixture.nativeElement.querySelector('.btn-traza-csv') as HTMLButtonElement;

    pdfBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    csvBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(downloadRequests).toEqual([
      { unidadId: 'UND-2026-0401', format: 'pdf' },
      { unidadId: 'UND-2026-0401', format: 'csv' },
    ]);
    expect(fixture.nativeElement.querySelector('.traza-summary-card .field-error')).toBeNull();

    // Probar error de descarga inline
    failDownload = true;
    pdfBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const errEl = fixture.nativeElement.querySelector('.traza-summary-card .field-error') as HTMLElement | null;
    expect(errEl).toBeTruthy();
  });

  it('debe soportar navegación sin parámetro :unidadId cuando withComponentInputBinding pasa undefined', async () => {
    const fixture = TestBed.createComponent(TrazabilidadComponent);
    fixture.componentRef.setInput('unidadId', undefined);
    fixture.detectChanges();

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/trazabilidad');
    fixture.detectChanges();

    const submitBtn = fixture.nativeElement.querySelector('.traza-submit-btn') as HTMLButtonElement;
    expect(submitBtn.textContent).toContain('Consultar');
    expect(fixture.nativeElement.querySelectorAll('.traza-recent-row .filter-pill').length).toBeGreaterThan(0);
    expect(fixture.nativeElement.querySelector('.traza-summary-card')).toBeTruthy();
  });
});
