import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { UnidadSangreResponseDTO } from '../../core/models/inventario.model';
import { EventoAuditItem, TrazabilidadUnidadReporte } from '../../core/models/reporte.model';
import { InventarioService } from '../../core/services/inventario.service';
import { ReportesService } from '../../core/services/reportes.service';
import {
  ensureCsvBomBlob,
  extractFilenameFromDisposition,
  readBlobText,
  triggerBlobDownload,
  verifyPdfBlob,
} from '../../core/utils/download.util';
import { extractApiError } from '../../core/utils/error.util';
import {
  extraerCodigoSolicitud,
  formatAccionAuditoria,
  formatDetalleEventoTrazabilidad,
  formatEstadoUnidad,
  formatFechaLegible,
  formatFechaSoloDia,
  formatHospital,
  formatOrigenUnidad,
  formatSectorHospital,
  formatTransicionEstado,
} from '../../core/utils/label.util';
import {
  IndicatorTone,
  StatusIndicatorComponent,
} from '../../shared/ui/status-indicator/status-indicator.component';

interface AccesoRapidoUnidad {
  unidadId: string;
  codigoBarras?: string;
  label: string;
}

const FALLBACK_RECENT_UNITS: readonly AccesoRapidoUnidad[] = [
  { unidadId: 'UND-2026-0401', label: 'UND-2026-0401' },
  { unidadId: 'UND-2026-0106', label: 'UND-2026-0106' },
  { unidadId: 'UND-2026-0101', label: 'UND-2026-0101' },
  { unidadId: 'UND-2026-0201', label: 'UND-2026-0201' },
] as const;

const SKELETON_META_COLS = [0, 1, 2, 3];
const SKELETON_TL_ROWS = [0, 1, 2];

@Component({
  selector: 'app-trazabilidad',
  standalone: true,
  imports: [FormsModule, RouterLink, StatusIndicatorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="dash-head-row">
      <h1 class="dash-title">Historial de unidad</h1>
      <a routerLink="/inventario" class="dash-card-link">
        <span>Ver inventario</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M9 18L15 12L9 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </a>
    </header>

    <section class="traza-search-block" aria-label="Buscar historial de unidad">
      <form class="traza-search-row" novalidate (ngSubmit)="consultarFormulario()">
        <div class="traza-input-wrap">
          <span class="code-search-icon" aria-hidden="true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
              <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2.1" />
              <path d="M20 20L16.2 16.2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" />
            </svg>
          </span>
          <input
            type="search"
            class="code-search-input traza-search-input tabular"
            placeholder="Buscar por código de unidad (UND-...) o bolsa (BL-...)"
            aria-label="Buscar por código de unidad o bolsa"
            [value]="queryTexto()"
            (input)="onQueryInput($any($event.target).value)"
          />
          @if (queryTexto()) {
            <button
              type="button"
              class="code-search-clear"
              aria-label="Limpiar búsqueda"
              (click)="limpiarBusqueda()"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
              </svg>
            </button>
          }
        </div>

        <button
          type="submit"
          class="btn btn-primary traza-submit-btn"
          [disabled]="loading()"
        >
          {{ loading() ? 'Consultando...' : 'Consultar' }}
        </button>
      </form>

      @if (errorBusqueda(); as errBusq) {
        <p class="field-error" role="alert" style="margin: 0;">{{ errBusq }}</p>
      }

      <div class="traza-recent-row" aria-label="Unidades recientes">
        <span class="traza-recent-label">Unidades recientes:</span>
        @for (item of unidadesRecientes(); track item.unidadId) {
          <button
            type="button"
            class="filter-pill filter-pill-sm tabular"
            [class.active]="reporte()?.unidadId === item.unidadId"
            (click)="seleccionarAccesoRapido(item.unidadId)"
          >
            {{ item.label }}
          </button>
        }
      </div>
    </section>

    @if (apiError(); as errMsg) {
      <div class="inline-error-row">
        <p class="field-error" role="alert">{{ errMsg }}</p>
        <button type="button" class="btn-retry" (click)="reintentar()">Reintentar</button>
      </div>
    }

    @if (loading()) {
      <div [attr.aria-busy]="true" aria-label="Cargando historial de la unidad">
        <section class="traza-summary-card">
          <div class="traza-rep-head">
            <div style="display: flex; flex-direction: column; gap: 0.45rem;">
              <span class="skeleton" style="width: 240px; height: 28px;"></span>
              <span class="skeleton" style="width: 190px; height: 15px;"></span>
            </div>
            <div class="traza-export-actions">
              <span class="skeleton" style="width: 145px; height: 44px;"></span>
              <span class="skeleton" style="width: 145px; height: 44px;"></span>
            </div>
          </div>

          <div class="traza-meta-grid">
            @for (col of skeletonMetaCols; track col) {
              <div class="traza-meta-col">
                <span class="skeleton" style="width: 85px; height: 14px;"></span>
                <span class="skeleton" style="width: 135px; height: 18px;"></span>
              </div>
            }
          </div>
        </section>

        <section class="traza-timeline-card">
          <div class="traza-tl-head">
            <span class="skeleton" style="width: 210px; height: 22px;"></span>
            <span class="skeleton" style="width: 190px; height: 36px;"></span>
          </div>
          <div class="traza-timeline">
            @for (row of skeletonTlRows; track row) {
              <div class="traza-ev-item">
                <span class="traza-node node-turquoise" aria-hidden="true"></span>
                <span class="skeleton" style="width: 220px; height: 16px;"></span>
                <span class="skeleton" style="width: 160px; height: 14px;"></span>
                <span class="skeleton" style="width: 85%; height: 14px;"></span>
              </div>
            }
          </div>
        </section>
      </div>
    } @else if (noEncontrada()) {
      <section class="cards-empty-card">
        <p class="table-empty-text">No se encontró ninguna unidad con el código ingresado.</p>
      </section>
    } @else if (reporte(); as rep) {
      <section class="traza-summary-card">
        <div class="traza-rep-head">
          <div>
            <div class="traza-id-line">
              <h2 class="traza-unit-id tabular">{{ rep.unidadId }}</h2>
              <span class="traza-blood-badge">{{ rep.tipoSangre }}{{ rep.factorRh }}</span>
              <app-status-indicator
                [tone]="toneForEstado(rep.estadoActual)"
                [label]="formatEstado(rep.estadoActual)"
              />
            </div>
            <p class="traza-barcode-sub tabular">Etiqueta: {{ rep.codigoBarras }}</p>
          </div>

          <div class="traza-export-actions no-print">
            <button
              type="button"
              class="btn-traza-pdf"
              [disabled]="descargandoPdf()"
              (click)="exportar('pdf')"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M14 2H7A2 2 0 0 0 5 4V20A2 2 0 0 0 7 22H17A2 2 0 0 0 19 20V7L14 2Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
                <path d="M12 11V17M9.5 14.5L12 17L14.5 14.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span>{{ descargandoPdf() ? 'Generando PDF...' : 'Descargar PDF' }}</span>
            </button>

            <button
              type="button"
              class="btn-traza-csv"
              [disabled]="descargandoCsv()"
              (click)="exportar('csv')"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" stroke-width="2" />
                <path d="M3 10H21M9 4V20" stroke="currentColor" stroke-width="2" />
              </svg>
              <span>{{ descargandoCsv() ? 'Generando Excel...' : 'Exportar Excel' }}</span>
            </button>
          </div>
        </div>

        @if (exportError(); as expErr) {
          <p class="field-error" role="alert" style="margin: 0.85rem 0 0;">{{ expErr }}</p>
        }

        <dl class="traza-meta-grid tabular">
          <div class="traza-meta-col">
            <dt class="traza-meta-label">Banco custodio</dt>
            <dd class="traza-meta-val">{{ formatHospitalLabel(rep.bancoId, rep.bancoNombre) }}</dd>
            @if (formatSector(rep.bancoId); as sector) {
              <span class="traza-meta-sub">{{ sector }}</span>
            }
          </div>

          <div class="traza-meta-col">
            <dt class="traza-meta-label">Extracción</dt>
            <dd class="traza-meta-val">{{ formatFechaDia(rep.fechaExtraccion) }}</dd>
          </div>

          <div class="traza-meta-col">
            <dt class="traza-meta-label">Vencimiento</dt>
            <dd
              class="traza-meta-val"
              [class.inv-exp-danger]="vencimientoEstado() === 'expired'"
              [class.inv-exp-warning]="vencimientoEstado() === 'soon'"
            >
              {{ formatFechaDia(rep.fechaCaducidad) }}
            </dd>
            <span class="traza-meta-sub">Vigencia de 42 días</span>
          </div>

          <div class="traza-meta-col">
            <dt class="traza-meta-label">Volumen y origen</dt>
            <dd class="traza-meta-val">{{ rep.volumenMl }} mL</dd>
            <span class="traza-meta-sub">{{ formatOrigen(rep.origen) }}</span>
          </div>
        </dl>
      </section>

      <section class="traza-timeline-card">
        <div class="traza-tl-head">
          <div class="traza-tl-title-group">
            <h2 class="dash-card-title">Recorrido de la bolsa</h2>
            <span class="traza-tl-count tabular">
              ({{ rep.historial.length }}
              {{ rep.historial.length === 1 ? 'movimiento' : 'movimientos' }})
            </span>
          </div>

          <div class="view-segmented" role="group" aria-label="Orden del recorrido">
            <button
              type="button"
              class="view-seg-btn"
              [class.active]="ordenTimeline() === 'cronologico'"
              [attr.aria-pressed]="ordenTimeline() === 'cronologico'"
              (click)="ordenTimeline.set('cronologico')"
            >
              Cronológico
            </button>
            <button
              type="button"
              class="view-seg-btn"
              [class.active]="ordenTimeline() === 'reciente'"
              [attr.aria-pressed]="ordenTimeline() === 'reciente'"
              (click)="ordenTimeline.set('reciente')"
            >
              Más recientes
            </button>
          </div>
        </div>

        @if (historialOrdenado().length === 0) {
          <p class="table-empty-text">Aún no hay movimientos registrados para esta unidad.</p>
        } @else {
          <div class="traza-timeline tabular">
            @for (ev of historialOrdenado(); track ev.id) {
              <div class="traza-ev-item">
                <span class="traza-node" [class]="nodeClassForEvento(ev)" aria-hidden="true"></span>

                <div class="traza-ev-top">
                  <span class="traza-ev-title">{{ formatAccion(ev.accion) }}</span>
                  <span class="traza-ev-time">{{ formatFechaHora(ev.timestamp) }}</span>
                </div>

                <div class="traza-ev-trans">
                  {{ formatTransicion(ev.estadoAnterior, ev.estadoNuevo) }}
                </div>

                <p class="traza-ev-detail">{{ formatDetalle(ev.detalle) }}</p>

                @if (extraerSolicitud(ev.detalle); as solId) {
                  <a [routerLink]="['/emergencias', solId]" class="traza-sol-link">
                    <span>Ver solicitud {{ solId }}</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M9 18L15 12L9 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  </a>
                }
              </div>
            }
          </div>
        }
      </section>
    } @else {
      <section class="cards-empty-card">
        <p class="table-empty-text">Ingresa un código de unidad o bolsa para ver su recorrido.</p>
      </section>
    }
  `,
})
export class TrazabilidadComponent implements OnInit {
  private readonly reportesService = inject(ReportesService);
  private readonly inventarioService = inject(InventarioService);
  private readonly location = inject(Location);

  readonly unidadId = input<string, string | undefined>('', {
    transform: (val) => (val ?? '').trim(),
  });

  protected readonly skeletonMetaCols = SKELETON_META_COLS;
  protected readonly skeletonTlRows = SKELETON_TL_ROWS;

  protected readonly queryTexto = signal('UND-2026-0401');
  protected readonly errorBusqueda = signal('');
  protected readonly catalogoUnidades = signal<UnidadSangreResponseDTO[]>([]);
  protected readonly reporte = signal<TrazabilidadUnidadReporte | null>(null);
  protected readonly loading = signal(false);
  protected readonly noEncontrada = signal(false);
  protected readonly apiError = signal('');
  protected readonly exportError = signal('');
  protected readonly descargandoPdf = signal(false);
  protected readonly descargandoCsv = signal(false);
  protected readonly ordenTimeline = signal<'cronologico' | 'reciente'>('cronologico');

  protected readonly unidadesRecientes = computed<readonly AccesoRapidoUnidad[]>(() => {
    const list = this.catalogoUnidades();
    if (list.length === 0) return FALLBACK_RECENT_UNITS;
    return list.slice(0, 4).map((u) => ({
      unidadId: u.unidadId,
      codigoBarras: u.codigoBarras,
      label: `${u.unidadId} · ${u.tipoSangre}${u.factorRh}`,
    }));
  });

  protected readonly historialOrdenado = computed<EventoAuditItem[]>(() => {
    const list = [...(this.reporte()?.historial ?? [])];
    if (this.ordenTimeline() === 'reciente') {
      return list.reverse();
    }
    return list;
  });

  protected readonly vencimientoEstado = computed<'ok' | 'soon' | 'expired'>(() => {
    const rep = this.reporte();
    if (!rep) return 'ok';
    if (rep.estadoActual === 'Caducada') return 'expired';
    const clean = (rep.fechaCaducidad || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return 'ok';
    const [y, m, d] = clean.split('-').map((n) => Number.parseInt(n, 10));
    const cad = new Date(y, m - 1, d, 12, 0, 0);
    const now = new Date();
    const hoy = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
    const dias = Math.round((cad.getTime() - hoy.getTime()) / (24 * 60 * 60 * 1000));
    if (dias <= 0) return 'expired';
    if (dias <= 7) return 'soon';
    return 'ok';
  });

  protected readonly formatOrigen = formatOrigenUnidad;
  protected readonly formatAccion = formatAccionAuditoria;
  protected readonly formatTransicion = formatTransicionEstado;
  protected readonly formatDetalle = formatDetalleEventoTrazabilidad;
  protected readonly formatFechaHora = formatFechaLegible;
  protected readonly formatFechaDia = formatFechaSoloDia;
  protected readonly formatSector = formatSectorHospital;
  protected readonly formatEstado = formatEstadoUnidad;
  protected readonly extraerSolicitud = extraerCodigoSolicitud;

  private ultimaConsultaCodigo = '';

  ngOnInit(): void {
    const paramId = (this.unidadId() ?? '').trim();
    if (paramId) {
      this.queryTexto.set(paramId);
    }

    // Cargar catálogo para resolver códigos de barras BL-... y accesos recientes
    this.inventarioService
      .listarUnidades()
      .pipe(catchError(() => of([] as UnidadSangreResponseDTO[])))
      .subscribe((unidades) => {
        this.catalogoUnidades.set(unidades);
        if (!paramId && !this.reporte() && unidades.length > 0 && this.queryTexto() === 'UND-2026-0401') {
          const existsDefault = unidades.some((u) => u.unidadId === 'UND-2026-0401');
          if (!existsDefault) {
            this.queryTexto.set(unidades[0].unidadId);
            this.consultarCodigo(unidades[0].unidadId, false);
          }
        }
      });

    this.consultarCodigo(this.queryTexto(), false);
  }

  onQueryInput(valor: string): void {
    this.queryTexto.set(valor ?? '');
    if (this.errorBusqueda()) this.errorBusqueda.set('');
  }

  limpiarBusqueda(): void {
    this.queryTexto.set('');
    this.errorBusqueda.set('');
  }

  seleccionarAccesoRapido(unidadId: string): void {
    this.queryTexto.set(unidadId);
    this.errorBusqueda.set('');
    this.consultarCodigo(unidadId, true);
  }

  consultarFormulario(): void {
    const raw = this.queryTexto().trim();
    if (!raw) {
      this.errorBusqueda.set('Ingresa un código de unidad o bolsa para consultar.');
      return;
    }
    this.errorBusqueda.set('');
    this.consultarCodigo(raw, true);
  }

  reintentar(): void {
    const codigo = this.ultimaConsultaCodigo || this.queryTexto().trim();
    if (codigo) {
      this.consultarCodigo(codigo, false);
    }
  }

  consultarCodigo(rawInput: string, syncUrl: boolean): void {
    const clean = rawInput.trim();
    if (!clean) return;

    const resolvedId = this.resolverCodigoAUnidadId(clean);
    if (resolvedId) {
      this.ejecutarConsulta(resolvedId, syncUrl);
      return;
    }

    // Si parece código de bolsa BL-... y aún no tenemos el catálogo, consultarlo primero
    if (/^BL-/i.test(clean) && this.catalogoUnidades().length === 0) {
      this.loading.set(true);
      this.noEncontrada.set(false);
      this.apiError.set('');
      this.inventarioService
        .listarUnidades()
        .pipe(catchError(() => of([] as UnidadSangreResponseDTO[])))
        .subscribe((unidades) => {
          this.catalogoUnidades.set(unidades);
          const match = this.buscarUnidadEnCatalogo(clean, unidades);
          this.ejecutarConsulta(match ?? clean, syncUrl);
        });
      return;
    }

    this.ejecutarConsulta(clean, syncUrl);
  }

  private resolverCodigoAUnidadId(raw: string): string | null {
    const match = this.buscarUnidadEnCatalogo(raw, this.catalogoUnidades());
    if (match) return match;
    if (/^BL-/i.test(raw) && this.catalogoUnidades().length === 0) {
      return null;
    }
    return raw;
  }

  private buscarUnidadEnCatalogo(
    raw: string,
    unidades: readonly UnidadSangreResponseDTO[]
  ): string | null {
    const target = raw.trim().toLowerCase();
    const found = unidades.find(
      (u) =>
        (u.codigoBarras || '').toLowerCase() === target ||
        (u.unidadId || '').toLowerCase() === target
    );
    return found?.unidadId ?? null;
  }

  private ejecutarConsulta(unidadId: string, syncUrl: boolean): void {
    this.ultimaConsultaCodigo = unidadId;
    this.loading.set(true);
    this.noEncontrada.set(false);
    this.apiError.set('');
    this.exportError.set('');

    if (syncUrl) {
      this.location.replaceState(`/trazabilidad/${encodeURIComponent(unidadId)}`);
    }

    this.reportesService.obtenerTrazabilidadJSON(unidadId).subscribe({
      next: (data) => {
        this.loading.set(false);
        this.noEncontrada.set(false);
        this.reporte.set(data);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.reporte.set(null);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.noEncontrada.set(true);
          return;
        }
        const parsed = extractApiError(err);
        if (parsed.status === 404) {
          this.noEncontrada.set(true);
          return;
        }
        this.apiError.set(
          parsed.detalle ? `${parsed.mensaje}. ${parsed.detalle}` : parsed.mensaje
        );
      },
    });
  }

  exportar(format: 'pdf' | 'csv'): void {
    const rep = this.reporte();
    if (!rep) return;

    this.exportError.set('');
    if (format === 'pdf') {
      this.descargandoPdf.set(true);
    } else {
      this.descargandoCsv.set(true);
    }

    this.reportesService.descargarTrazabilidadRespuesta(rep.unidadId, format).subscribe({
      next: async (resp) => {
        const fallbackName = `historial-${rep.unidadId}.${format}`;
        const filename = extractFilenameFromDisposition(
          resp.headers.get('Content-Disposition'),
          fallbackName
        );
        const blob = resp.body;

        if (!blob || blob.size === 0) {
          this.finalizarDescarga(format);
          this.exportError.set('El servidor devolvió un archivo vacío.');
          return;
        }

        if (format === 'pdf') {
          const check = await verifyPdfBlob(blob);
          this.finalizarDescarga('pdf');
          if (!check.ok) {
            this.exportError.set(check.error ?? 'No se pudo descargar el PDF.');
            return;
          }
          triggerBlobDownload(blob, filename);
          return;
        }

        const bomBlob = await ensureCsvBomBlob(blob);
        this.finalizarDescarga('csv');
        triggerBlobDownload(bomBlob, filename);
      },
      error: async (err: unknown) => {
        this.finalizarDescarga(format);
        if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
          try {
            const raw = await readBlobText(err.error);
            const json = JSON.parse(raw) as { mensaje?: string; detalle?: string };
            this.exportError.set(
              json.mensaje || json.detalle || 'No pudimos generar el archivo solicitado.'
            );
            return;
          } catch {
            // continúa con extractApiError
          }
        }
        const parsed = extractApiError(err);
        this.exportError.set(
          parsed.detalle ? `${parsed.mensaje}. ${parsed.detalle}` : parsed.mensaje
        );
      },
    });
  }

  private finalizarDescarga(format: 'pdf' | 'csv'): void {
    if (format === 'pdf') {
      this.descargandoPdf.set(false);
    } else {
      this.descargandoCsv.set(false);
    }
  }

  formatHospitalLabel(bancoId?: string | null, fallback?: string): string {
    if (bancoId) return formatHospital(bancoId);
    return fallback || 'Hospital de la red';
  }

  toneForEstado(estado: string): IndicatorTone {
    switch (estado) {
      case 'Disponible':
        return 'ok';
      case 'Reservada':
        return 'ink';
      case 'Caducada':
        return 'critical';
      default:
        return 'neutral';
    }
  }

  nodeClassForEvento(ev: EventoAuditItem): string {
    if (ev.accion === 'CONFIRMAR_TRANSFUSION' || ev.estadoNuevo === 'Transfundida') {
      return 'node-green';
    }
    if (ev.estadoNuevo === 'Caducada') {
      return 'node-red';
    }
    if (ev.accion === 'LIBERAR_RESERVA_POR_CANCELACION' || ev.accion === 'ACTUALIZAR_ESTADO_UNIDAD') {
      return 'node-yellow';
    }
    return 'node-turquoise';
  }
}
