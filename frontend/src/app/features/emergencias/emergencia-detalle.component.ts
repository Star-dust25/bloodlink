import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EmergenciaMatchingResponseDTO } from '../../core/models/emergencia.model';
import { AuthService } from '../../core/services/auth.service';
import { EmergenciasService } from '../../core/services/emergencias.service';
import { ScrollLockService } from '../../core/services/scroll-lock.service';
import { ExtractedError, extractApiError } from '../../core/utils/error.util';
import {
  formatEstadoSolicitud,
  formatFechaLegible,
  formatHospital,
  formatSectorHospital,
  formatUrgencia,
} from '../../core/utils/label.util';
import { ConfirmModalComponent } from '../../shared/ui/confirm-modal/confirm-modal.component';
import { RedBancosMapComponent } from '../../shared/ui/red-bancos-map/red-bancos-map.component';
import { IndicatorTone, StatusIndicatorComponent } from '../../shared/ui/status-indicator/status-indicator.component';
import { SuccessModalComponent } from '../../shared/ui/success-modal/success-modal.component';

@Component({
  selector: 'app-emergencia-detalle',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    StatusIndicatorComponent,
    RedBancosMapComponent,
    ConfirmModalComponent,
    SuccessModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'cerrarMenuAcciones()',
    '(document:keydown.escape)': 'onEscapeKey()',
  },
  template: `
    <div class="detail-shell">
      <header class="detail-header-wrap">
        <a routerLink="/emergencias" class="form-back-link">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span>Volver</span>
        </a>

        <div class="detail-head-row">
          <div class="detail-head-left">
            <h1 class="form-page-title tabular">
              {{ solicitud()?.solicitudId || solicitudId() }}
            </h1>
            @if (solicitud(); as sol) {
              <div class="detail-head-meta">
                <app-status-indicator
                  [tone]="toneForEstado(sol.estadoSolicitud)"
                  [label]="formatEstado(sol.estadoSolicitud)"
                />
                <span class="meta-sep" aria-hidden="true">·</span>
                <span class="tabular">{{ formatFecha(sol.fechaHora) }}</span>
              </div>
            }
          </div>

          @if (solicitud(); as sol) {
            @if (mostrarConfirmar(sol) || mostrarCancelar(sol)) {
              <div class="actions-menu-anchor" (click)="$event.stopPropagation()">
                <button
                  type="button"
                  class="menu-dots-btn"
                  aria-label="Acciones de la solicitud"
                  aria-haspopup="menu"
                  [attr.aria-expanded]="menuAccionesAbierto()"
                  (click)="toggleMenuAcciones($event)"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="12" cy="5.5" r="1.75" fill="currentColor" />
                    <circle cx="12" cy="12" r="1.75" fill="currentColor" />
                    <circle cx="12" cy="18.5" r="1.75" fill="currentColor" />
                  </svg>
                </button>

                @if (menuAccionesAbierto()) {
                  <div class="actions-dropdown" role="menu" aria-label="Acciones disponibles">
                    @if (mostrarConfirmar(sol)) {
                      <button
                        type="button"
                        role="menuitem"
                        class="actions-menu-item"
                        (click)="elegirConfirmar()"
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="M5 13L9.5 17.5L19 7" stroke="#2A8191" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
                        </svg>
                        <span>Confirmar atención</span>
                      </button>
                    }
                    @if (mostrarCancelar(sol)) {
                      <button
                        type="button"
                        role="menuitem"
                        class="actions-menu-item item-danger"
                        (click)="elegirCancelar()"
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="M6 6L18 18M18 6L6 18" stroke="#C9353F" stroke-width="2.2" stroke-linecap="round" />
                        </svg>
                        <span>Cancelar solicitud</span>
                      </button>
                    }
                  </div>
                }
              </div>
            }
          }
        </div>
      </header>

      @if (apiError() && solicitud(); as actionErr) {
        <p class="field-error" role="alert">{{ formatErrorText(apiError()!) }}</p>
      }

      @if (cargando()) {
        <div class="detail-summary-card" aria-busy="true" aria-label="Cargando detalle de la emergencia">
          <div class="summary-col">
            <span class="skeleton" style="width: 75px; height: 14px;"></span>
            <span class="skeleton" style="width: 64px; height: 28px;"></span>
            <span class="skeleton" style="width: 165px; height: 15px;"></span>
          </div>
          <div class="summary-col summary-col-sep">
            <span class="skeleton" style="width: 120px; height: 14px;"></span>
            <span class="skeleton" style="width: 175px; height: 20px;"></span>
            <span class="skeleton" style="width: 125px; height: 15px;"></span>
          </div>
          <div class="summary-col summary-col-sep">
            <span class="skeleton" style="width: 105px; height: 14px;"></span>
            <span class="skeleton" style="width: 170px; height: 20px;"></span>
            <span class="skeleton" style="width: 145px; height: 15px;"></span>
          </div>
        </div>

        <div class="detail-section-card" aria-hidden="true">
          <span class="skeleton" style="width: 140px; height: 20px;"></span>
          <span class="skeleton" style="width: 100%; height: 300px; border-radius: 20px;"></span>
        </div>
      } @else if (apiError() && !solicitud()) {
        <section class="detail-section-card">
          <p class="field-error" role="alert">{{ formatErrorText(apiError()!) }}</p>
          <div>
            <button type="button" class="btn-retry" (click)="cargarDetalle()">
              Reintentar
            </button>
          </div>
        </section>
      } @else if (solicitud(); as sol) {
        <section class="detail-summary-card tabular" aria-label="Resumen clínico de la solicitud">
          <div class="summary-col">
            <span class="summary-label">Solicitud</span>
            <span class="summary-blood">{{ sol.tipoSangreReq || 'O' }}{{ sol.factorRhReq || '+' }}</span>
            <span class="summary-sub">
              {{ sol.cantidadReq ?? 1 }} {{ (sol.cantidadReq ?? 1) === 1 ? 'unidad' : 'unidades' }} · {{ formatUrg(sol.urgencia) }}
            </span>
          </div>

          <div class="summary-col summary-col-sep">
            <span class="summary-label">Hospital solicitante</span>
            <span class="summary-main">{{ formatHospitalLabel(sol.hospitalOrigenId) }}</span>
            @if (formatSector(sol.hospitalOrigenId); as sector) {
              <span class="summary-sub">{{ sector }}</span>
            }
          </div>

          <div class="summary-col summary-col-sep">
            <span class="summary-label">Banco asignado</span>
            @if (sol.bancoAsignado; as banco) {
              <span class="summary-main">{{ formatNombreBanco(banco.bancoId, banco.nombre) }}</span>
              <span class="summary-sub">
                @if (sol.origenAsignacion === 'LOCAL' || banco.bancoId === sol.hospitalOrigenId) {
                  En el mismo hospital
                } @else {
                  A {{ banco.distanciaKm }} km · ~{{ banco.tiempoEstimadoMin }} min
                }
              </span>
            } @else {
              <span class="summary-muted">Sin stock disponible</span>
              <span class="summary-sub">Convocatoria enviada a donantes</span>
            }
          </div>
        </section>

        <section class="surface-card detail-map-card">
          <div class="map-panel-head">
            <h2 class="map-panel-title">Mapa de la red</h2>
            <div class="map-legend">
              <span class="map-legend-item">
                <span class="legend-dot legend-dot-origin" aria-hidden="true"></span>
                <span>Solicitante</span>
              </span>
              @if (sol.bancoAsignado && sol.bancoAsignado.bancoId !== sol.hospitalOrigenId) {
                <span class="map-legend-item">
                  <span class="legend-dot legend-dot-dest" aria-hidden="true"></span>
                  <span>Banco asignado</span>
                </span>
              } @else {
                <span class="map-legend-item">
                  <span class="legend-dot legend-dot-net" aria-hidden="true"></span>
                  <span>Bancos en red</span>
                </span>
              }
            </div>
          </div>
          @if (sol.fallbackJurisdiccionUsado) {
            <p class="detail-note-muted">
              Banco seleccionado por zona y distrito mediante el modo respaldo.
            </p>
          }
          <div class="detail-map-frame">
            <app-red-bancos-map
              [hospitalOrigenId]="sol.hospitalOrigenId || 'HOSP-MINSA-01'"
              [hospitalDestinoId]="sol.bancoAsignado?.bancoId ?? null"
              [interactive]="false"
              [modoRespaldo]="sol.fallbackJurisdiccionUsado"
            />
          </div>
        </section>

        @if (sol.unidadesAsignadas.length > 0) {
          <section class="detail-section-card">
            <h2 class="detail-sec-title">
              Unidades reservadas
              <span class="count-subtle tabular">({{ sol.unidadesAsignadas.length }})</span>
            </h2>

            <div class="emerg-table-scroll">
              <table class="emerg-table unidades-table tabular">
              <colgroup>
                <col style="width: 46%" />
                <col style="width: 24%" />
                <col style="width: 30%" />
              </colgroup>
              <thead>
                <tr>
                  <th>Código de bolsa</th>
                  <th>Grupo sanguíneo</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                @for (u of sol.unidadesAsignadas; track u.unidadId) {
                  <tr>
                    <td><strong>{{ u.codigoBarras || u.unidadId }}</strong></td>
                    <td>
                      <span class="unit-blood-accent">
                        {{ sol.tipoSangreReq || 'O' }}{{ sol.factorRhReq || '+' }}
                      </span>
                    </td>
                    <td>
                      <div class="unit-status-inline">
                        <app-status-indicator
                          [tone]="sol.estadoSolicitud === 'Atendida' ? 'ok' : 'ink'"
                          [label]="sol.estadoSolicitud === 'Atendida' ? 'Transfundida' : 'Reservada'"
                        />
                        @if (puedeVerTrazabilidad()) {
                          <a [routerLink]="['/trazabilidad', u.unidadId]" class="row-ver-link">
                            <span>Ver</span>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M9 6L15 12L9 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                            </svg>
                          </a>
                        }
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
            </div>
          </section>
        } @else {
          <section class="detail-units-empty">
            <h2 class="detail-sec-title">Unidades reservadas</h2>
            <p class="empty-inline">Sin bolsas reservadas por el momento.</p>
          </section>
        }

        @if (sol.motivoCancelacion) {
          <section class="detail-section-card">
            <h2 class="detail-sec-title">Motivo de cancelación</h2>
            <p class="empty-inline">{{ sol.motivoCancelacion }}</p>
          </section>
        }
      }

      @if (modalMotivoAbierto() && solicitud(); as sol) {
        <div class="reason-modal-backdrop" (click)="cerrarModalMotivo()">
          <div
            class="reason-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancelReasonTitle"
            (click)="$event.stopPropagation()"
          >
            <h2 id="cancelReasonTitle" class="reason-modal-title">Cancelar solicitud</h2>
            <p class="reason-modal-copy">
              @if (sol.unidadesAsignadas.length > 0) {
                Las bolsas reservadas volverán a quedar disponibles en el banco.
              } @else {
                Se detendrá la búsqueda activa para esta solicitud.
              }
            </p>

            <form class="form-stack" novalidate (ngSubmit)="continuarCancelacion()">
              <div class="cancel-input-group">
                <label class="field-label" for="motivoCancelacionInput">Motivo de cancelación</label>
                <input
                  id="motivoCancelacionInput"
                  name="motivoCancelacion"
                  type="text"
                  class="input cancel-input-52"
                  [class.input-error]="!!errorMotivo()"
                  placeholder="Ej. Paciente trasladado o requerimiento cubierto"
                  [value]="motivoCancelacion()"
                  (input)="onMotivoInput($any($event.target).value)"
                />
                @if (errorMotivo(); as errMotivo) {
                  <p class="field-error" role="alert">{{ errMotivo }}</p>
                }
              </div>

              <div class="reason-modal-actions">
                <button
                  type="button"
                  class="reason-btn reason-btn-back"
                  (click)="cerrarModalMotivo()"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  class="reason-btn reason-btn-next"
                >
                  Continuar
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <app-confirm-modal
        [open]="modalConfirmarAbierto()"
        title="¿Confirmar atención?"
        [message]="'Se registrará que las unidades reservadas de ' + codigoActivo() + ' fueron entregadas y transfundidas al paciente.'"
        cancelLabel="Volver"
        [confirmLabel]="procesando() ? 'Confirmando...' : 'Sí, confirmar'"
        confirmTone="primary"
        [busy]="procesando()"
        (cancel)="modalConfirmarAbierto.set(false)"
        (confirm)="ejecutarConfirmacion()"
      />

      <app-confirm-modal
        [open]="modalCancelarAbierto()"
        title="¿Confirmar cancelación?"
        [message]="'Se anulará la solicitud ' + codigoActivo() + ' por el motivo: &quot;' + motivoCancelacion().trim() + '&quot;. Esta acción no se puede deshacer.'"
        cancelLabel="Volver"
        [confirmLabel]="procesando() ? 'Cancelando...' : 'Sí, cancelar'"
        confirmTone="danger"
        [busy]="procesando()"
        (cancel)="modalCancelarAbierto.set(false)"
        (confirm)="ejecutarCancelacion()"
      />

      <app-success-modal
        [open]="!!modalExito()"
        [title]="modalExito()?.title || ''"
        [message]="modalExito()?.message || ''"
        [tone]="modalExito()?.tone || 'turquoise'"
        buttonLabel="Entendido"
        (closed)="modalExito.set(null)"
      />
    </div>
  `,
})
export class EmergenciaDetalleComponent implements OnInit {
  private readonly emergenciasService = inject(EmergenciasService);
  private readonly authService = inject(AuthService);
  private readonly scrollLock = inject(ScrollLockService);

  readonly solicitudId = input.required<string>();

  constructor() {
    effect((onCleanup) => {
      if (this.modalMotivoAbierto()) {
        this.scrollLock.lock();
        onCleanup(() => this.scrollLock.unlock());
      }
    });
  }

  protected readonly solicitud = signal<EmergenciaMatchingResponseDTO | null>(null);
  protected readonly cargando = signal(false);
  protected readonly procesando = signal(false);
  protected readonly apiError = signal<ExtractedError | null>(null);
  protected readonly errorMotivo = signal('');
  protected readonly modalExito = signal<{
    title: string;
    message: string;
    tone: 'turquoise' | 'neutral';
  } | null>(null);
  protected readonly menuAccionesAbierto = signal(false);
  protected readonly modalMotivoAbierto = signal(false);
  protected readonly modalConfirmarAbierto = signal(false);
  protected readonly modalCancelarAbierto = signal(false);
  protected readonly motivoCancelacion = signal('');

  protected readonly formatEstado = formatEstadoSolicitud;
  protected readonly formatUrg = formatUrgencia;
  protected readonly formatHospitalLabel = formatHospital;
  protected readonly formatSector = formatSectorHospital;
  protected readonly formatFecha = formatFechaLegible;

  protected readonly esMedico = computed(() => this.authService.currentRole() === 'MEDICO');
  protected readonly puedeConfirmar = computed(() =>
    this.authService.hasRole(['MEDICO', 'PERSONAL_BANCO'])
  );
  protected readonly puedeVerTrazabilidad = computed(() =>
    this.authService.hasRole(['COORDINADOR', 'PERSONAL_BANCO'])
  );
  protected readonly codigoActivo = computed(
    () => this.solicitud()?.solicitudId || this.solicitudId()
  );

  ngOnInit(): void {
    this.cargarDetalle();
  }

  cargarDetalle(): void {
    this.cargando.set(true);
    this.apiError.set(null);
    this.emergenciasService.obtenerSolicitud(this.solicitudId()).subscribe({
      next: (data) => {
        this.cargando.set(false);
        this.solicitud.set(data);
      },
      error: (err) => {
        this.cargando.set(false);
        this.apiError.set(extractApiError(err));
      },
    });
  }

  mostrarConfirmar(sol: EmergenciaMatchingResponseDTO): boolean {
    return sol.estadoSolicitud === 'Reservada' && this.puedeConfirmar();
  }

  mostrarCancelar(sol: EmergenciaMatchingResponseDTO): boolean {
    return (
      this.esMedico() &&
      (sol.estadoSolicitud === 'Reservada' || sol.estadoSolicitud === 'En Espera de Donantes')
    );
  }

  toggleMenuAcciones(event: Event): void {
    event.stopPropagation();
    this.menuAccionesAbierto.update((v) => !v);
  }

  cerrarMenuAcciones(): void {
    if (this.menuAccionesAbierto()) {
      this.menuAccionesAbierto.set(false);
    }
  }

  onEscapeKey(): void {
    this.cerrarMenuAcciones();
    if (this.modalMotivoAbierto()) {
      this.cerrarModalMotivo();
    }
  }

  elegirConfirmar(): void {
    this.menuAccionesAbierto.set(false);
    this.apiError.set(null);
    this.modalConfirmarAbierto.set(true);
  }

  elegirCancelar(): void {
    this.menuAccionesAbierto.set(false);
    this.apiError.set(null);
    this.errorMotivo.set('');
    this.modalMotivoAbierto.set(true);
  }

  cerrarModalMotivo(): void {
    this.modalMotivoAbierto.set(false);
    this.errorMotivo.set('');
  }

  onMotivoInput(value: string): void {
    this.motivoCancelacion.set(value ?? '');
    if (this.errorMotivo()) {
      this.errorMotivo.set('');
    }
    if (this.apiError()) {
      this.apiError.set(null);
    }
  }

  continuarCancelacion(): void {
    if (this.motivoCancelacion().trim().length < 5) {
      this.errorMotivo.set('Ingresa el motivo de cancelación para continuar.');
      return;
    }
    this.errorMotivo.set('');
    this.modalMotivoAbierto.set(false);
    this.modalCancelarAbierto.set(true);
  }

  ejecutarConfirmacion(): void {
    const sol = this.solicitud();
    if (!sol) return;

    this.procesando.set(true);
    this.apiError.set(null);
    this.modalExito.set(null);

    this.emergenciasService.confirmarTransfusion(sol.solicitudId).subscribe({
      next: (updated) => {
        this.procesando.set(false);
        this.modalConfirmarAbierto.set(false);
        this.solicitud.set(updated);
        this.modalExito.set({
          tone: 'turquoise',
          title: 'Atención confirmada',
          message: `Se registró la entrega y transfusión de las unidades para ${updated.solicitudId}.`,
        });
      },
      error: (err) => {
        this.procesando.set(false);
        this.modalConfirmarAbierto.set(false);
        this.apiError.set(extractApiError(err));
      },
    });
  }

  ejecutarCancelacion(): void {
    const sol = this.solicitud();
    const motivo = this.motivoCancelacion().trim();
    if (!sol || motivo.length < 5) return;

    const teniaUnidades = sol.unidadesAsignadas.length > 0;

    this.procesando.set(true);
    this.apiError.set(null);
    this.modalExito.set(null);

    this.emergenciasService.cancelarSolicitud(sol.solicitudId, { motivo }).subscribe({
      next: (updated) => {
        this.procesando.set(false);
        this.modalCancelarAbierto.set(false);
        this.solicitud.set(updated);
        this.motivoCancelacion.set('');
        this.modalExito.set({
          tone: 'neutral',
          title: 'Solicitud cancelada',
          message: teniaUnidades
            ? `La solicitud ${updated.solicitudId} fue anulada y las bolsas volvieron a estar disponibles en el banco.`
            : `La solicitud ${updated.solicitudId} fue anulada y se detuvo la búsqueda activa.`,
        });
      },
      error: (err) => {
        this.procesando.set(false);
        this.modalCancelarAbierto.set(false);
        this.apiError.set(extractApiError(err));
      },
    });
  }

  formatNombreBanco(bancoId: string, nombreBackend: string): string {
    const corto = formatHospital(bancoId);
    return corto !== bancoId ? corto : nombreBackend;
  }

  formatErrorText(err: ExtractedError): string {
    const raw = (err.mensaje || err.detalle || '').trim();
    if (!raw) return 'No pudimos completar la operación. Intenta nuevamente.';
    const cap = raw.charAt(0).toUpperCase() + raw.slice(1);
    return /[.!?]$/.test(cap) ? cap : `${cap}.`;
  }

  toneForEstado(estado: string): IndicatorTone {
    switch (estado) {
      case 'Atendida':
        return 'ok';
      case 'Reservada':
        return 'ink';
      case 'En Espera de Donantes':
        return 'critical';
      case 'Cancelada':
        return 'neutral';
      default:
        return 'warning';
    }
  }
}
