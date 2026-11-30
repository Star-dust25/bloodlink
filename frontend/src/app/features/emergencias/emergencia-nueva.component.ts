import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  BANCOS_PIURA_CATALOGO,
  FACTORES_RH,
  GRUPOS_SANGUINEOS,
} from '../../core/config/api.config';
import {
  CrearEmergenciaRequest,
  EmergenciaSinStockConflictDTO,
  UrgenciaNivel,
} from '../../core/models/emergencia.model';
import { FactorRh, TipoSangre } from '../../core/models/inventario.model';
import { AuthService } from '../../core/services/auth.service';
import { EmergenciasService } from '../../core/services/emergencias.service';
import { extractApiError } from '../../core/utils/error.util';
import { formatHospital } from '../../core/utils/label.util';
import { ConfirmModalComponent } from '../../shared/ui/confirm-modal/confirm-modal.component';
import { RedBancosMapComponent } from '../../shared/ui/red-bancos-map/red-bancos-map.component';
import { StatusIndicatorComponent } from '../../shared/ui/status-indicator/status-indicator.component';

interface HospitalCardOption {
  id: string;
  nombre: string;
  detalle: string;
}

const HOSPITALES_CARDS: readonly HospitalCardOption[] = [
  {
    id: 'HOSP-MINSA-01',
    nombre: 'Hospital Santa Rosa',
    detalle: 'MINSA · Piura Oeste',
  },
  {
    id: 'HOSP-ESSALUD-04',
    nombre: 'Hospital Cayetano Heredia',
    detalle: 'EsSalud · Castilla',
  },
  {
    id: 'HOSP-MINSA-02',
    nombre: 'Hospital de Apoyo Sullana',
    detalle: 'MINSA · Sullana',
  },
  {
    id: 'CLIN-PRIV-01',
    nombre: 'Clínica Miraflores',
    detalle: 'Privada · Castilla',
  },
] as const;

const MIN_CANTIDAD = 1;
const MAX_CANTIDAD = 20;

@Component({
  selector: 'app-emergencia-nueva',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    StatusIndicatorComponent,
    RedBancosMapComponent,
    ConfirmModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="emerg-nueva-shell">
      @if (!conflictoSinStock()) {
        <header class="form-head-row">
          <h1 class="form-page-title">Nueva solicitud</h1>
          <a routerLink="/emergencias" class="form-back-link">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>Volver</span>
          </a>
        </header>
      }

      @if (conflictoSinStock(); as conf) {
        <div class="conflict-centered-wrap">
          <section class="form-card conflict-card-clean step-fade">
            <app-status-indicator
              tone="critical"
              label="Buscando donantes"
            />

            <h2 class="step-title">Sin stock disponible en la red</h2>
            <p class="conflict-copy-clean">
              Tu solicitud fue registrada y ya enviamos avisos a donantes voluntarios compatibles con
              el grupo <strong class="tabular">{{ tipoSangreReq }}{{ factorRhReq }}</strong>.
            </p>

            <dl class="success-strip tabular">
              <div class="strip-col">
                <dt class="strip-label">Código de solicitud</dt>
                <dd class="strip-code">{{ conf.solicitudId }}</dd>
              </div>
              <div class="strip-col strip-col-divider">
                <dt class="strip-label">Grupo solicitado</dt>
                <dd class="strip-blood">{{ tipoSangreReq }}{{ factorRhReq }}</dd>
              </div>
            </dl>

            <div class="conflict-actions-clean">
              <a [routerLink]="['/emergencias', conf.solicitudId]" class="btn btn-primary">
                Ver solicitud
              </a>
              <a routerLink="/emergencias" class="btn btn-secondary">
                Volver a emergencias
              </a>
            </div>
          </section>
        </div>
      } @else {
        <div class="emerg-nueva-grid">
          <section class="form-card">
            <form class="form-stack" novalidate (ngSubmit)="solicitarConfirmacion()">
              <div class="field">
                <span class="field-label">Hospital solicitante</span>
                <div class="hospital-grid" role="radiogroup" aria-label="Hospital solicitante">
                  @for (h of hospitalOpciones; track h.id) {
                    <button
                      type="button"
                      role="radio"
                      class="hosp-option-card"
                      [class.selected]="hospitalOrigenId() === h.id"
                      [attr.aria-checked]="hospitalOrigenId() === h.id"
                      (click)="seleccionarHospital(h.id)"
                    >
                      <span class="hosp-card-top">
                        <span class="hosp-card-title">{{ h.nombre }}</span>
                        @if (hospitalOrigenId() === h.id) {
                          <svg class="hosp-check" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path d="M5 13L9.5 17.5L19 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
                          </svg>
                        }
                      </span>
                      <span class="hosp-card-sub">{{ h.detalle }}</span>
                    </button>
                  }
                </div>
                @if (errorHospital(); as errHosp) {
                  <p class="field-error" role="alert">{{ errHosp }}</p>
                }
              </div>

              <div class="blood-row-shared">
                <div class="field">
                  <span class="field-label">Grupo sanguíneo</span>
                  <div class="pill-group-shared" role="radiogroup" aria-label="Grupo sanguíneo">
                    @for (g of grupos; track g) {
                      <button
                        type="button"
                        role="radio"
                        class="choice-pill-yellow tabular"
                        [class.selected]="tipoSangreReq === g"
                        [attr.aria-checked]="tipoSangreReq === g"
                        (click)="tipoSangreReq = g; serverError.set('')"
                      >
                        {{ g }}
                      </button>
                    }
                  </div>
                </div>

                <div class="field">
                  <span class="field-label">Factor Rh</span>
                  <div class="pill-group-shared rh-group-shared" role="radiogroup" aria-label="Factor Rh">
                    @for (rh of factoresRh; track rh) {
                      <button
                        type="button"
                        role="radio"
                        class="choice-pill-yellow tabular"
                        [class.selected]="factorRhReq === rh"
                        [attr.aria-checked]="factorRhReq === rh"
                        (click)="factorRhReq = rh; serverError.set('')"
                      >
                        {{ rh }}
                      </button>
                    }
                  </div>
                </div>
              </div>

              <div class="two-col-controls">
                <div class="field">
                  <label class="field-label" for="cantidadInput">Cantidad de unidades</label>
                  <div class="qty-stepper" [class.input-error]="!!errorCantidad()">
                    <button
                      type="button"
                      class="qty-step-btn"
                      aria-label="Disminuir unidades"
                      [disabled]="cantidadNumerica() <= 1"
                      (click)="cambiarCantidad(-1)"
                    >
                      -
                    </button>
                    <input
                      id="cantidadInput"
                      name="cantidadReq"
                      type="text"
                      inputmode="numeric"
                      maxlength="2"
                      class="qty-input tabular"
                      [ngModel]="cantidadTexto"
                      (ngModelChange)="onCantidadInput($event)"
                      (blur)="validarCantidad()"
                    />
                    <button
                      type="button"
                      class="qty-step-btn"
                      aria-label="Aumentar unidades"
                      [disabled]="cantidadNumerica() >= 20"
                      (click)="cambiarCantidad(1)"
                    >
                      +
                    </button>
                  </div>
                  @if (errorCantidad(); as errCant) {
                    <p class="field-error" role="alert">{{ errCant }}</p>
                  }
                </div>

                <div class="field">
                  <span class="field-label">Prioridad</span>
                  <div class="priority-segmented" role="radiogroup" aria-label="Prioridad de la emergencia">
                    <button
                      type="button"
                      role="radio"
                      class="priority-option"
                      [class.selected]="urgencia === 'ALTA_VITAL'"
                      [attr.aria-checked]="urgencia === 'ALTA_VITAL'"
                      (click)="urgencia = 'ALTA_VITAL'"
                    >
                      Emergencia vital
                    </button>
                    <button
                      type="button"
                      role="radio"
                      class="priority-option"
                      [class.selected]="urgencia === 'MEDIA'"
                      [attr.aria-checked]="urgencia === 'MEDIA'"
                      (click)="urgencia = 'MEDIA'"
                    >
                      Prioridad media
                    </button>
                  </div>
                </div>
              </div>

              <label class="discreet-check">
                <input
                  type="checkbox"
                  name="simularFalloMapas"
                  [ngModel]="simularFalloMapas()"
                  (ngModelChange)="simularFalloMapas.set(!!$event)"
                />
                <span>Buscar por zona si el mapa no responde</span>
              </label>

              @if (serverError(); as srvErr) {
                <p class="field-error" role="alert">{{ srvErr }}</p>
              }

              <button
                type="submit"
                class="btn btn-primary submit-yellow-full"
                [disabled]="loading()"
              >
                {{ loading() ? 'Buscando unidades...' : 'Buscar y reservar unidades' }}
              </button>
            </form>
          </section>

          <aside class="map-panel-card" aria-label="Mapa de bancos de sangre en Piura">
            <div class="map-panel-head">
              <h2 class="map-panel-title">Red de bancos en Piura</h2>
              <div class="map-legend">
                <span class="map-legend-item">
                  <span class="legend-dot legend-dot-origin" aria-hidden="true"></span>
                  <span>Solicitante</span>
                </span>
                <span class="map-legend-item">
                  <span class="legend-dot legend-dot-net" aria-hidden="true"></span>
                  <span>Bancos en red</span>
                </span>
              </div>
            </div>

            <div class="map-panel-frame">
              <app-red-bancos-map
                [hospitalOrigenId]="hospitalOrigenId()"
                [interactive]="true"
                [modoRespaldo]="simularFalloMapas()"
                (hospitalSelected)="seleccionarHospital($event)"
              />
            </div>
          </aside>
        </div>
      }

      <app-confirm-modal
        [open]="modalConfirmarAbierto()"
        title="¿Confirmar solicitud de unidades?"
        [message]="resumenConfirmacion()"
        cancelLabel="Revisar datos"
        [confirmLabel]="loading() ? 'Buscando...' : 'Sí, buscar y reservar'"
        confirmTone="primary"
        [busy]="loading()"
        (cancel)="cancelarConfirmacion()"
        (confirm)="ejecutarMatching()"
      />
    </div>
  `,
})
export class EmergenciaNuevaComponent {
  private readonly emergenciasService = inject(EmergenciasService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly hospitalOpciones = HOSPITALES_CARDS;
  protected readonly grupos = GRUPOS_SANGUINEOS;
  protected readonly factoresRh = FACTORES_RH;

  protected readonly hospitalOrigenId = signal(this.resolverHospitalInicial());
  protected tipoSangreReq: TipoSangre = 'O';
  protected factorRhReq: FactorRh = '+';
  protected cantidadTexto = '2';
  protected urgencia: UrgenciaNivel = 'ALTA_VITAL';
  protected readonly simularFalloMapas = signal(false);

  protected readonly loading = signal(false);
  protected readonly modalConfirmarAbierto = signal(false);
  protected readonly errorHospital = signal('');
  protected readonly errorCantidad = signal('');
  protected readonly serverError = signal('');
  protected readonly conflictoSinStock = signal<EmergenciaSinStockConflictDTO | null>(null);

  private resolverHospitalInicial(): string {
    const userHosp = this.authService.currentUser()?.hospitalId;
    const existe = HOSPITALES_CARDS.some((h) => h.id === userHosp);
    return existe && userHosp ? userHosp : 'HOSP-MINSA-01';
  }

  private resolverCoordenadas(hospitalId: string): string {
    return BANCOS_PIURA_CATALOGO.find((b) => b.id === hospitalId)?.coordenadas ?? '';
  }

  seleccionarHospital(hospitalId: string): void {
    if (!HOSPITALES_CARDS.some((h) => h.id === hospitalId)) return;
    this.hospitalOrigenId.set(hospitalId);
    this.errorHospital.set('');
    this.serverError.set('');
  }

  cantidadNumerica(): number {
    const n = Number.parseInt(this.cantidadTexto, 10);
    return Number.isNaN(n) ? 0 : n;
  }

  cambiarCantidad(delta: number): void {
    const base = this.cantidadNumerica() || MIN_CANTIDAD;
    const next = Math.min(MAX_CANTIDAD, Math.max(MIN_CANTIDAD, base + delta));
    this.cantidadTexto = String(next);
    this.errorCantidad.set('');
    this.serverError.set('');
  }

  onCantidadInput(raw: string): void {
    const digits = (raw || '').replace(/\D/g, '');
    this.cantidadTexto = digits;
    if (this.esCantidadValida(digits)) {
      this.errorCantidad.set('');
    }
    this.serverError.set('');
  }

  validarCantidad(): boolean {
    if (!this.esCantidadValida(this.cantidadTexto)) {
      this.errorCantidad.set('Ingresa una cantidad válida (mínimo 1 unidad).');
      return false;
    }
    this.errorCantidad.set('');
    return true;
  }

  private esCantidadValida(raw: string): boolean {
    if (!/^\d+$/.test(raw)) return false;
    const num = Number.parseInt(raw, 10);
    return Number.isInteger(num) && num >= MIN_CANTIDAD && num <= MAX_CANTIDAD;
  }

  resumenConfirmacion(): string {
    const qty = this.cantidadNumerica() || MIN_CANTIDAD;
    const unidadLabel = qty === 1 ? 'unidad' : 'unidades';
    const urgLabel = this.urgencia === 'ALTA_VITAL' ? 'Emergencia vital' : 'Prioridad media';
    return `Solicitarás ${qty} ${unidadLabel} ${this.tipoSangreReq}${this.factorRhReq} (${urgLabel}) para ${formatHospital(this.hospitalOrigenId())}.`;
  }

  private validarFormulario(): { hospId: string; coords: string; cantidad: number } | null {
    const hospId = this.hospitalOrigenId();
    const coords = this.resolverCoordenadas(hospId);
    const hospitalValido = !!coords;
    if (!hospitalValido) {
      this.errorHospital.set('Selecciona un hospital válido de la red.');
    } else {
      this.errorHospital.set('');
    }

    const cantidadValida = this.validarCantidad();
    if (!hospitalValido || !cantidadValida) {
      return null;
    }

    return {
      hospId,
      coords,
      cantidad: Number.parseInt(this.cantidadTexto, 10),
    };
  }

  solicitarConfirmacion(): void {
    const valid = this.validarFormulario();
    if (!valid) {
      this.modalConfirmarAbierto.set(false);
      return;
    }
    this.serverError.set('');
    this.modalConfirmarAbierto.set(true);
  }

  cancelarConfirmacion(): void {
    if (this.loading()) return;
    this.modalConfirmarAbierto.set(false);
  }

  ejecutarMatching(): void {
    const valid = this.validarFormulario();
    if (!valid) {
      this.modalConfirmarAbierto.set(false);
      return;
    }

    const medicoId = this.authService.currentUser()?.id ?? 0;

    const payload: CrearEmergenciaRequest = {
      hospitalOrigenId: valid.hospId,
      coordenadasOrigen: valid.coords,
      medicoId,
      tipoSangreReq: this.tipoSangreReq,
      factorRhReq: this.factorRhReq,
      cantidadReq: valid.cantidad,
      urgencia: this.urgencia,
      simularFalloMapas: this.simularFalloMapas(),
    };

    this.loading.set(true);
    this.serverError.set('');
    this.conflictoSinStock.set(null);

    this.emergenciasService.crearSolicitudYMatching(payload).subscribe({
      next: (resp) => {
        this.loading.set(false);
        this.modalConfirmarAbierto.set(false);
        void this.router.navigate(['/emergencias', resp.solicitudId]);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.modalConfirmarAbierto.set(false);
        if (err instanceof HttpErrorResponse && err.status === 409 && err.error?.solicitudId) {
          this.conflictoSinStock.set(err.error as EmergenciaSinStockConflictDTO);
          return;
        }
        const parsed = extractApiError(err);
        const raw = (parsed.mensaje || parsed.detalle || 'No pudimos procesar la solicitud.').trim();
        const cap = raw.charAt(0).toUpperCase() + raw.slice(1);
        this.serverError.set(/[.!?]$/.test(cap) ? cap : `${cap}.`);
      },
    });
  }
}
