import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { FACTORES_RH, GRUPOS_SANGUINEOS } from '../../core/config/api.config';
import {
  FactorRh,
  RegistrarUnidadRequest,
  TipoSangre,
  UnidadSangreResponseDTO,
} from '../../core/models/inventario.model';
import { AuthService } from '../../core/services/auth.service';
import { InventarioService } from '../../core/services/inventario.service';
import { extractApiError } from '../../core/utils/error.util';
import { formatHospital } from '../../core/utils/label.util';
import { ConfirmModalComponent } from '../../shared/ui/confirm-modal/confirm-modal.component';
import {
  DatePickerComponent,
  formatLocalIsoDate,
  parseLocalIsoDate,
} from '../../shared/ui/date-picker/date-picker.component';
import { RedBancosMapComponent } from '../../shared/ui/red-bancos-map/red-bancos-map.component';

interface HospitalCardOption {
  id: string;
  nombre: string;
  detalle: string;
}

interface TipoDonacionOption {
  value: string;
  label: string;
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

const TIPOS_DONACION: readonly TipoDonacionOption[] = [
  { value: 'DONACION_VOLUNTARIA', label: 'Voluntaria' },
  { value: 'CAMPANA_REGIONAL_MINSA', label: 'Campaña regional' },
  { value: 'REPOSICION_FAMILIAR', label: 'Reposición familiar' },
] as const;

const DIAS_VIGENCIA = 42;
const MIN_VOLUMEN_ML = 200;
const MAX_VOLUMEN_ML = 600;
const STEP_VOLUMEN_ML = 50;

@Component({
  selector: 'app-unidad-nueva',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    RedBancosMapComponent,
    ConfirmModalComponent,
    DatePickerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="emerg-nueva-shell">
      @if (!unidadCreada()) {
        <header class="form-head-row">
          <h1 class="form-page-title">Registrar unidad</h1>
          <a routerLink="/inventario" class="form-back-link">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>Volver</span>
          </a>
        </header>
      }

      @if (unidadCreada(); as u) {
        <div class="conflict-centered-wrap">
          <section class="form-card conflict-card-clean step-fade" aria-live="polite">
            <div class="unit-success-icon" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                <path d="M5 13L9.5 17.5L19 7" stroke="#2A8191" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </div>

            <h1 class="step-title">Unidad registrada</h1>
            <p class="conflict-copy-clean">
              La bolsa ya forma parte del stock disponible en
              <strong>{{ formatHospitalLabel(u.bancoId) }}</strong>.
            </p>

            <dl class="success-strip success-strip-3 tabular">
              <div class="strip-col">
                <dt class="strip-label">Código de etiqueta</dt>
                <dd class="strip-code strip-code-turquoise">{{ u.codigoBarras || u.unidadId }}</dd>
              </div>
              <div class="strip-col strip-col-divider">
                <dt class="strip-label">Grupo sanguíneo</dt>
                <dd class="strip-blood strip-blood-ink">{{ u.tipoSangre }}{{ u.factorRh }}</dd>
              </div>
              <div class="strip-col strip-col-divider">
                <dt class="strip-label">Vencimiento</dt>
                <dd class="strip-date">{{ formatFechaCortaEs(u.fechaCaducidad) }}</dd>
              </div>
            </dl>

            <div class="conflict-actions-clean">
              <button type="button" class="btn btn-primary" (click)="resetForm()">
                Registrar otra unidad
              </button>
              <a routerLink="/inventario" class="btn success-cta">
                Volver a inventario
              </a>
            </div>
          </section>
        </div>
      } @else {
        <div class="emerg-nueva-grid">
          <section class="form-card">
            <form class="form-stack" novalidate (ngSubmit)="solicitarConfirmacion()">
              <div class="field">
                <span class="field-label">Banco que custodia la unidad</span>
                <div class="hospital-grid" role="radiogroup" aria-label="Banco que custodia la unidad">
                  @for (h of hospitalOpciones; track h.id) {
                    <button
                      type="button"
                      role="radio"
                      class="hosp-option-card"
                      [class.selected]="hospitalId() === h.id"
                      [attr.aria-checked]="hospitalId() === h.id"
                      (click)="seleccionarHospital(h.id)"
                    >
                      <span class="hosp-card-top">
                        <span class="hosp-card-title">{{ h.nombre }}</span>
                        @if (hospitalId() === h.id) {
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
                        [class.selected]="tipoSangre() === g"
                        [attr.aria-checked]="tipoSangre() === g"
                        (click)="tipoSangre.set(g); serverError.set('')"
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
                        [class.selected]="factorRh() === rh"
                        [attr.aria-checked]="factorRh() === rh"
                        (click)="factorRh.set(rh); serverError.set('')"
                      >
                        {{ rh }}
                      </button>
                    }
                  </div>
                </div>
              </div>

              <div class="field">
                <span class="field-label">Tipo de donación</span>
                <div class="donation-segmented" role="radiogroup" aria-label="Tipo de donación">
                  @for (op of tiposDonacion; track op.value) {
                    <button
                      type="button"
                      role="radio"
                      class="priority-option"
                      [class.selected]="origen() === op.value"
                      [attr.aria-checked]="origen() === op.value"
                      (click)="origen.set(op.value); serverError.set('')"
                    >
                      {{ op.label }}
                    </button>
                  }
                </div>
              </div>

              <div class="two-col-controls">
                <div class="field">
                  <span class="field-label">Fecha de extracción</span>
                  <app-date-picker
                    [value]="fechaExtraccion()"
                    label="Fecha de extracción"
                    placement="top"
                    [maxDate]="hoyIso"
                    [invalid]="!!errorFecha()"
                    (valueChange)="onFechaChange($event)"
                  />
                  @if (errorFecha(); as errFecha) {
                    <p class="field-error" role="alert">{{ errFecha }}</p>
                  } @else if (fechaVencimientoLegible(); as vto) {
                    <span class="unit-exp-hint tabular">Vence el {{ vto }} (42 días)</span>
                  }
                </div>

                <div class="field">
                  <label class="field-label" for="volumenInput">Volumen (mL)</label>
                  <div class="qty-stepper" [class.input-error]="!!errorVolumen()">
                    <button
                      type="button"
                      class="qty-step-btn"
                      aria-label="Disminuir volumen"
                      [disabled]="volumenNumerico() <= minVolumen"
                      (click)="cambiarVolumen(-stepVolumen)"
                    >
                      -
                    </button>
                    <div class="vol-input-wrap">
                      <input
                        id="volumenInput"
                        name="volumenMl"
                        type="text"
                        inputmode="numeric"
                        maxlength="3"
                        class="qty-input tabular"
                        [ngModel]="volumenTexto"
                        (ngModelChange)="onVolumenInput($event)"
                        (blur)="validarVolumen()"
                      />
                      <span class="vol-unit-suffix">mL</span>
                    </div>
                    <button
                      type="button"
                      class="qty-step-btn"
                      aria-label="Aumentar volumen"
                      [disabled]="volumenNumerico() >= maxVolumen"
                      (click)="cambiarVolumen(stepVolumen)"
                    >
                      +
                    </button>
                  </div>
                  @if (errorVolumen(); as errVol) {
                    <p class="field-error" role="alert">{{ errVol }}</p>
                  }
                </div>
              </div>

              @if (serverError(); as srvErr) {
                <p class="field-error" role="alert">{{ srvErr }}</p>
              }

              <button
                type="submit"
                class="btn btn-primary submit-yellow-full"
                [disabled]="loading()"
              >
                {{ loading() ? 'Registrando...' : 'Registrar unidad' }}
              </button>
            </form>
          </section>

          <aside class="map-panel-card" aria-label="Ubicación del banco en Piura">
            <div class="map-panel-head">
              <h2 class="map-panel-title">Ubicación del banco</h2>
              <div class="map-legend">
                <span class="map-legend-item">
                  <span class="legend-dot legend-dot-origin" aria-hidden="true"></span>
                  <span>Banco custodio</span>
                </span>
                <span class="map-legend-item">
                  <span class="legend-dot legend-dot-net" aria-hidden="true"></span>
                  <span>Otros bancos</span>
                </span>
              </div>
            </div>

            <div class="map-panel-frame">
              <app-red-bancos-map
                [hospitalOrigenId]="hospitalId()"
                [interactive]="true"
                (hospitalSelected)="seleccionarHospital($event)"
              />
            </div>
          </aside>
        </div>
      }

      <app-confirm-modal
        [open]="modalConfirmarAbierto()"
        title="¿Registrar esta unidad?"
        [message]="resumenConfirmacion()"
        cancelLabel="Revisar datos"
        [confirmLabel]="loading() ? 'Registrando...' : 'Sí, registrar'"
        confirmTone="primary"
        [busy]="loading()"
        (cancel)="cancelarConfirmacion()"
        (confirm)="ejecutarRegistro()"
      />
    </div>
  `,
})
export class UnidadNuevaComponent {
  private readonly inventarioService = inject(InventarioService);
  private readonly authService = inject(AuthService);

  protected readonly hospitalOpciones = HOSPITALES_CARDS;
  protected readonly grupos = GRUPOS_SANGUINEOS;
  protected readonly factoresRh = FACTORES_RH;
  protected readonly tiposDonacion = TIPOS_DONACION;
  protected readonly minVolumen = MIN_VOLUMEN_ML;
  protected readonly maxVolumen = MAX_VOLUMEN_ML;
  protected readonly stepVolumen = STEP_VOLUMEN_ML;
  protected readonly hoyIso = formatLocalIsoDate(new Date());

  protected readonly hospitalId = signal(this.resolverHospitalInicial());
  protected readonly tipoSangre = signal<TipoSangre>('O');
  protected readonly factorRh = signal<FactorRh>('+');
  protected readonly origen = signal<string>('DONACION_VOLUNTARIA');
  protected readonly fechaExtraccion = signal<string>(this.hoyIso);
  protected volumenTexto = '450';

  protected readonly loading = signal(false);
  protected readonly modalConfirmarAbierto = signal(false);
  protected readonly errorHospital = signal('');
  protected readonly errorFecha = signal('');
  protected readonly errorVolumen = signal('');
  protected readonly serverError = signal('');
  protected readonly unidadCreada = signal<UnidadSangreResponseDTO | null>(null);

  protected readonly fechaVencimientoLegible = computed(() => {
    const ext = parseLocalIsoDate(this.fechaExtraccion());
    if (!ext) return '';
    const vto = new Date(ext.getFullYear(), ext.getMonth(), ext.getDate() + DIAS_VIGENCIA, 12, 0, 0);
    return this.formatearFechaCorta(vto);
  });

  private resolverHospitalInicial(): string {
    const userHosp = this.authService.currentUser()?.hospitalId;
    const existe = HOSPITALES_CARDS.some((h) => h.id === userHosp);
    return existe && userHosp ? userHosp : 'HOSP-MINSA-01';
  }

  seleccionarHospital(id: string): void {
    if (!HOSPITALES_CARDS.some((h) => h.id === id)) return;
    this.hospitalId.set(id);
    this.errorHospital.set('');
    this.serverError.set('');
  }

  onFechaChange(iso: string): void {
    this.fechaExtraccion.set(iso);
    this.validarFecha();
    this.serverError.set('');
  }

  volumenNumerico(): number {
    const n = Number.parseInt(this.volumenTexto, 10);
    return Number.isNaN(n) ? 0 : n;
  }

  cambiarVolumen(delta: number): void {
    const base = this.volumenNumerico() || 450;
    const next = Math.min(MAX_VOLUMEN_ML, Math.max(MIN_VOLUMEN_ML, base + delta));
    this.volumenTexto = String(next);
    this.errorVolumen.set('');
    this.serverError.set('');
  }

  onVolumenInput(raw: string): void {
    const digits = (raw || '').replace(/\D/g, '');
    this.volumenTexto = digits;
    if (this.esVolumenValido(digits)) {
      this.errorVolumen.set('');
    }
    this.serverError.set('');
  }

  validarFecha(): boolean {
    const ext = parseLocalIsoDate(this.fechaExtraccion());
    const hoy = parseLocalIsoDate(formatLocalIsoDate(new Date()));
    if (!ext || !hoy) {
      this.errorFecha.set('Selecciona una fecha de extracción válida.');
      return false;
    }

    if (ext.getTime() > hoy.getTime()) {
      this.errorFecha.set('La fecha de extracción no puede ser futura.');
      return false;
    }

    const caducidad = new Date(
      ext.getFullYear(),
      ext.getMonth(),
      ext.getDate() + DIAS_VIGENCIA,
      12,
      0,
      0
    );
    if (caducidad.getTime() <= hoy.getTime()) {
      this.errorFecha.set('La unidad ya superó los 42 días de vigencia y está vencida.');
      return false;
    }

    this.errorFecha.set('');
    return true;
  }

  validarVolumen(): boolean {
    if (!this.esVolumenValido(this.volumenTexto)) {
      this.errorVolumen.set(`Ingresa un volumen válido entre ${MIN_VOLUMEN_ML} y ${MAX_VOLUMEN_ML} mL.`);
      return false;
    }
    this.errorVolumen.set('');
    return true;
  }

  private esVolumenValido(raw: string): boolean {
    if (!/^\d+$/.test(raw)) return false;
    const num = Number.parseInt(raw, 10);
    return Number.isInteger(num) && num >= MIN_VOLUMEN_ML && num <= MAX_VOLUMEN_ML;
  }

  resumenConfirmacion(): string {
    const vol = this.volumenNumerico() || 450;
    const vto = this.fechaVencimientoLegible();
    return `Se ingresará 1 bolsa ${this.tipoSangre()}${this.factorRh()} (${vol} mL) en ${formatHospital(this.hospitalId())} con vencimiento el ${vto}.`;
  }

  private validarFormulario(): RegistrarUnidadRequest | null {
    const hospOk = HOSPITALES_CARDS.some((h) => h.id === this.hospitalId());
    this.errorHospital.set(hospOk ? '' : 'Selecciona un banco válido de la red.');

    const fechaOk = this.validarFecha();
    const volOk = this.validarVolumen();

    if (!hospOk || !fechaOk || !volOk) {
      return null;
    }

    return {
      bancoId: this.hospitalId(),
      tipoSangre: this.tipoSangre(),
      factorRh: this.factorRh(),
      volumenMl: Number.parseInt(this.volumenTexto, 10),
      fechaExtraccion: this.fechaExtraccion(),
      origen: this.origen(),
    };
  }

  solicitarConfirmacion(): void {
    const payload = this.validarFormulario();
    if (!payload) {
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

  ejecutarRegistro(): void {
    const payload = this.validarFormulario();
    if (!payload) {
      this.modalConfirmarAbierto.set(false);
      return;
    }

    this.loading.set(true);
    this.serverError.set('');

    this.inventarioService.registrarUnidad(payload).subscribe({
      next: (creada) => {
        this.loading.set(false);
        this.modalConfirmarAbierto.set(false);
        this.unidadCreada.set(creada);
      },
      error: (err) => {
        this.loading.set(false);
        this.modalConfirmarAbierto.set(false);
        const parsed = extractApiError(err);
        if (parsed.status === 422) {
          this.errorFecha.set('La unidad ya superó los 42 días de vigencia y está vencida.');
          return;
        }
        const raw = (parsed.mensaje || parsed.detalle || 'No pudimos registrar la unidad.').trim();
        const cap = raw.charAt(0).toUpperCase() + raw.slice(1);
        this.serverError.set(/[.!?]$/.test(cap) ? cap : `${cap}.`);
      },
    });
  }

  resetForm(): void {
    this.unidadCreada.set(null);
    this.modalConfirmarAbierto.set(false);
    this.serverError.set('');
    this.errorHospital.set('');
    this.errorFecha.set('');
    this.errorVolumen.set('');
    this.fechaExtraccion.set(formatLocalIsoDate(new Date()));
    this.volumenTexto = '450';
  }

  formatHospitalLabel(bancoId?: string | null): string {
    return formatHospital(bancoId);
  }

  formatFechaCortaEs(iso?: string | null): string {
    const parsed = parseLocalIsoDate((iso || '').slice(0, 10));
    if (!parsed) return iso || 'Sin fecha';
    return this.formatearFechaCorta(parsed);
  }

  private formatearFechaCorta(date: Date): string {
    return new Intl.DateTimeFormat('es-PE', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
      .format(date)
      .replace(/\./g, '')
      .trim();
  }
}
