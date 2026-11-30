import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DashboardMetricas, StockPorGrupoKPI } from '../../core/models/reporte.model';
import { AuthService } from '../../core/services/auth.service';
import { ReportesService } from '../../core/services/reportes.service';
import { ExtractedError, extractApiError } from '../../core/utils/error.util';
import { formatEstadoSolicitud } from '../../core/utils/label.util';
import {
  IndicatorTone,
  StatusIndicatorComponent,
} from '../../shared/ui/status-indicator/status-indicator.component';

const ESTADOS_EMERGENCIA_ORDEN = [
  'Reservada',
  'En Espera de Donantes',
  'Atendida',
  'Cancelada',
] as const;

const SKELETON_GRUPOS = [0, 1, 2, 3, 4, 5, 6, 7];
const SKELETON_ESTADOS = [0, 1, 2, 3];

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, StatusIndicatorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dash-head-row">
      <h1 class="dash-title">Resumen general</h1>

      <div class="dash-head-actions">
        <button
          type="button"
          class="btn-refresh"
          [disabled]="ocupada()"
          (click)="cargarDashboard()"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            [class.icon-spin]="ocupada()"
          >
            <path
              d="M21 12A9 9 0 1 1 18.36 5.64M21 4V9H16"
              stroke="currentColor"
              stroke-width="2.1"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span>{{ actualizando() ? 'Actualizando...' : 'Actualizar' }}</span>
        </button>

        @if (esMedico()) {
          <a routerLink="/emergencias/nueva" class="btn btn-primary">
            Nueva solicitud
          </a>
        } @else if (esPersonalBanco()) {
          <a routerLink="/inventario/nueva" class="btn btn-primary">
            Registrar unidad
          </a>
        }
      </div>
    </div>

    @if (apiError(); as err) {
      <div class="inline-error-row">
        <p class="field-error" role="alert">{{ formatErrorText(err) }}</p>
        <button type="button" class="btn-retry" (click)="cargarDashboard()">Reintentar</button>
      </div>
    }

    @if (cargandoInicial()) {
      <div [attr.aria-busy]="true" aria-label="Cargando resumen general">
        <section class="dash-summary-strip">
          @for (col of skeletonEstados; track col) {
            <div class="dash-sum-col">
              <div class="dash-sum-item">
                <span class="skeleton" style="width: 96px; height: 14px;"></span>
                <span class="skeleton" style="width: 128px; height: 28px;"></span>
                <span class="skeleton" style="width: 112px; height: 14px;"></span>
              </div>
            </div>
          }
        </section>

        <div class="dash-main-grid">
          <section class="dash-card">
            <div class="dash-card-head">
              <span class="skeleton" style="width: 230px; height: 20px;"></span>
              <span class="skeleton" style="width: 95px; height: 16px;"></span>
            </div>
            <div class="dash-bars-list">
              @for (g of skeletonGrupos; track g) {
                <div class="dash-bar-row">
                  <div class="dash-bar-meta">
                    <span class="skeleton" style="width: 34px; height: 16px;"></span>
                    <span class="skeleton" style="width: 92px; height: 14px;"></span>
                  </div>
                  <span class="skeleton" style="width: 100%; height: 8px;"></span>
                </div>
              }
            </div>
          </section>

          <div class="dash-side-stack">
            <section class="dash-card">
              <div class="dash-card-head">
                <span class="skeleton" style="width: 175px; height: 20px;"></span>
                <span class="skeleton" style="width: 72px; height: 16px;"></span>
              </div>
              <div class="dash-state-list">
                @for (e of skeletonEstados; track e) {
                  <div class="dash-state-row">
                    <span class="skeleton" style="width: 130px; height: 16px;"></span>
                    <span class="skeleton" style="width: 28px; height: 16px;"></span>
                  </div>
                }
              </div>
            </section>

            <section class="dash-card">
              <div class="dash-card-head">
                <span class="skeleton" style="width: 150px; height: 20px;"></span>
              </div>
              <div class="dash-attention-list">
                <span class="skeleton" style="width: 88%; height: 18px;"></span>
                <span class="skeleton" style="width: 72%; height: 18px;"></span>
              </div>
            </section>
          </div>
        </div>
      </div>
    } @else if (metricas(); as m) {
      <div [class.tbody-refreshing]="actualizando()">
        <!-- FRANJA RESUMEN UNIFICADA DE 4 MÉTRICAS -->
        <section class="dash-summary-strip tabular" aria-label="Indicadores clave de la red">
          <div class="dash-sum-col">
            <a routerLink="/inventario" class="dash-sum-item">
              <span class="inv-sum-label">Disponibles</span>
              <div class="inv-sum-val-row">
                <span class="inv-sum-num">{{ m.totalUnidadesDisponibles }}</span>
                <span class="inv-sum-unit">
                  {{ m.totalUnidadesDisponibles === 1 ? 'unidad' : 'unidades' }}
                </span>
              </div>
              <span class="inv-sum-sub">
                En {{ m.totalBancosRed }} {{ m.totalBancosRed === 1 ? 'hospital' : 'hospitales' }}
              </span>
            </a>
          </div>

          <div class="dash-sum-col">
            <a routerLink="/emergencias" class="dash-sum-item">
              <span class="inv-sum-label">Emergencias activas</span>
              <div class="inv-sum-val-row">
                <span class="inv-sum-num">{{ emergenciasActivasCalculadas() }}</span>
              </div>
              <span class="inv-sum-sub">{{ emergenciasActivasSubtexto() }}</span>
            </a>
          </div>

          <div class="dash-sum-col">
            <a routerLink="/notificaciones" class="dash-sum-item">
              <span class="inv-sum-label">Por vencer (≤ 7 días)</span>
              <div class="inv-sum-val-row">
                <span class="inv-sum-num">{{ m.unidadesProximasACaducar7d }}</span>
              </div>
              @if (m.unidadesAlertaRoja3d > 0) {
                <app-status-indicator
                  tone="critical"
                  [label]="m.unidadesAlertaRoja3d + (m.unidadesAlertaRoja3d === 1 ? ' crítica' : ' críticas')"
                />
              } @else if (m.unidadesProximasACaducar7d > 0) {
                <app-status-indicator tone="warning" label="Revisar pronto" />
              } @else {
                <span class="inv-sum-sub">Ninguna</span>
              }
            </a>
          </div>

          <div class="dash-sum-col">
            @if (puedeVerDonantes()) {
              <a routerLink="/donantes" class="dash-sum-item">
                <span class="inv-sum-label">Donantes voluntarios</span>
                <div class="inv-sum-val-row">
                  <span class="inv-sum-num">{{ m.donantesHabilitados }}</span>
                </div>
                <span class="inv-sum-sub">Registrados en red</span>
              </a>
            } @else {
              <div class="dash-sum-item">
                <span class="inv-sum-label">Donantes voluntarios</span>
                <div class="inv-sum-val-row">
                  <span class="inv-sum-num">{{ m.donantesHabilitados }}</span>
                </div>
                <span class="inv-sum-sub">Registrados en red</span>
              </div>
            }
          </div>
        </section>

        <!-- GRILLA PRINCIPAL EN 2 COLUMNAS EQUILIBRADAS -->
        <div class="dash-main-grid">
          <!-- COLUMNA IZQUIERDA: DISPONIBILIDAD POR GRUPO SANGUÍNEO -->
          <section class="dash-card">
            <div class="dash-card-head">
              <h2 class="dash-card-title">Disponibilidad por grupo sanguíneo</h2>
              <a routerLink="/inventario" class="dash-card-link">
                <span>Ver inventario</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M9 18L15 12L9 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </a>
            </div>

            <div class="dash-bars-list tabular">
              @for (item of m.stockPorTipoSangre; track item.grupoSanguineo) {
                <div class="dash-bar-row">
                  <div class="dash-bar-meta">
                    <span class="dash-group-name">{{ item.grupoSanguineo }}</span>
                    <span>
                      @if (item.unidadesDisponibles === 0) {
                        <span class="dash-no-stock">Sin stock</span>
                      } @else {
                        <span class="dash-bar-counts">
                          {{ item.unidadesDisponibles }}
                          {{ item.unidadesDisponibles === 1 ? 'disponible' : 'disponibles' }}
                        </span>
                      }
                      @if (item.unidadesReservadas > 0) {
                        <span class="dash-bar-counts">
                          · {{ item.unidadesReservadas }}
                          {{ item.unidadesReservadas === 1 ? 'reservada' : 'reservadas' }}
                        </span>
                      }
                    </span>
                  </div>
                  <div class="dash-bar-track">
                    <div
                      class="dash-bar-fill"
                      [class.fill-low]="item.unidadesDisponibles > 0 && item.unidadesDisponibles <= 2"
                      [class.fill-ok]="item.unidadesDisponibles >= 3"
                      [style.width.%]="barPercentage(item)"
                    ></div>
                  </div>
                </div>
              }
            </div>
          </section>

          <!-- COLUMNA DERECHA: EMERGENCIAS POR ESTADO + REQUIERE ATENCIÓN -->
          <div class="dash-side-stack">
            <section class="dash-card">
              <div class="dash-card-head">
                <h2 class="dash-card-title">Emergencias por estado</h2>
                <a routerLink="/emergencias" class="dash-card-link">
                  <span>Ver todas</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M9 18L15 12L9 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </a>
              </div>

              <div class="dash-state-list tabular">
                @for (est of estadosEmergenciaFilas(); track est.estado) {
                  <a routerLink="/emergencias" class="dash-state-row">
                    <app-status-indicator
                      [tone]="est.tone"
                      [label]="est.label"
                    />
                    <span class="dash-state-count">{{ est.cantidad }}</span>
                  </a>
                }
              </div>

              <div class="dash-state-foot tabular">
                Total registradas: {{ m.totalEmergencias }}
              </div>
            </section>

            <section class="dash-card">
              <div class="dash-card-head">
                <h2 class="dash-card-title">Requiere atención</h2>
              </div>

              @if (hayAlertasPrioritarias()) {
                <div class="dash-attention-list tabular">
                  @if (gruposSinStock().length > 0) {
                    <div class="dash-attention-row">
                      <div class="dash-att-main">
                        <span class="att-dot att-dot-critical" aria-hidden="true"></span>
                        <div class="dash-att-copy">
                          <span class="dash-att-text">Sin stock disponible</span>
                          <div class="att-group-pills">
                            @for (grupo of gruposSinStock(); track grupo) {
                              <span class="att-group-pill">{{ grupo }}</span>
                            }
                          </div>
                        </div>
                      </div>
                      <a routerLink="/inventario" class="dash-att-link">Ver inventario</a>
                    </div>
                  }

                  @if (m.unidadesProximasACaducar7d > 0) {
                    <div class="dash-attention-row">
                      <div class="dash-att-main">
                        <span
                          class="att-dot"
                          [class.att-dot-critical]="m.unidadesAlertaRoja3d > 0"
                          [class.att-dot-warning]="m.unidadesAlertaRoja3d === 0"
                          aria-hidden="true"
                        ></span>
                        <div class="dash-att-copy">
                          <span class="dash-att-text">
                            {{ m.unidadesProximasACaducar7d }}
                            {{ m.unidadesProximasACaducar7d === 1 ? 'unidad próxima' : 'unidades próximas' }} a vencer
                          </span>
                        </div>
                      </div>
                      <a routerLink="/notificaciones" class="dash-att-link">Revisar</a>
                    </div>
                  }

                  @if (buscandoDonantesCount() > 0) {
                    <div class="dash-attention-row">
                      <div class="dash-att-main">
                        <span class="att-dot att-dot-critical" aria-hidden="true"></span>
                        <div class="dash-att-copy">
                          <span class="dash-att-text">
                            {{ buscandoDonantesCount() }}
                            {{ buscandoDonantesCount() === 1 ? 'emergencia buscando' : 'emergencias buscando' }} donantes
                          </span>
                        </div>
                      </div>
                      <a routerLink="/emergencias" class="dash-att-link">Ver solicitudes</a>
                    </div>
                  }
                </div>
              } @else {
                <div class="dash-attention-ok">
                  <span class="att-dot att-dot-ok" aria-hidden="true"></span>
                  <span>Red estable. No hay alertas prioritarias en este momento.</span>
                </div>
              }
            </section>
          </div>
        </div>
      </div>
    }
  `,
})
export class DashboardComponent implements OnInit {
  private readonly reportesService = inject(ReportesService);
  private readonly authService = inject(AuthService);

  protected readonly skeletonGrupos = SKELETON_GRUPOS;
  protected readonly skeletonEstados = SKELETON_ESTADOS;

  protected readonly metricas = signal<DashboardMetricas | null>(null);
  private readonly primeraCargaCompletada = signal(false);
  protected readonly cargandoInicial = signal(false);
  protected readonly actualizando = signal(false);
  protected readonly ocupada = computed(() => this.cargandoInicial() || this.actualizando());
  protected readonly apiError = signal<ExtractedError | null>(null);

  protected readonly esMedico = computed(() => this.authService.currentRole() === 'MEDICO');
  protected readonly esPersonalBanco = computed(
    () => this.authService.currentRole() === 'PERSONAL_BANCO'
  );
  protected readonly puedeVerDonantes = computed(() =>
    this.authService.hasRole(['COORDINADOR', 'PERSONAL_BANCO'])
  );

  protected readonly reservadasCount = computed(() =>
    this.cantidadPorEstado('Reservada')
  );

  protected readonly buscandoDonantesCount = computed(() =>
    this.cantidadPorEstado('En Espera de Donantes')
  );

  protected readonly emergenciasActivasCalculadas = computed(
    () => this.reservadasCount() + this.buscandoDonantesCount()
  );

  protected readonly emergenciasActivasSubtexto = computed(() => {
    const res = this.reservadasCount();
    const busc = this.buscandoDonantesCount();
    if (res === 0 && busc === 0) return 'Sin solicitudes activas';
    return `${res} ${res === 1 ? 'reservada' : 'reservadas'} · ${busc} buscando`;
  });

  protected readonly estadosEmergenciaFilas = computed<
    Array<{ estado: string; label: string; tone: IndicatorTone; cantidad: number }>
  >(() => {
    const list = this.metricas()?.emergenciasPorEstado ?? [];
    const byEstado = new Map(list.map((e) => [e.estado, e.cantidad]));
    return ESTADOS_EMERGENCIA_ORDEN.map((estado) => ({
      estado,
      label: formatEstadoSolicitud(estado),
      tone: this.toneForEstado(estado),
      cantidad: byEstado.get(estado) ?? 0,
    }));
  });

  protected readonly gruposSinStock = computed(() =>
    (this.metricas()?.stockPorTipoSangre ?? [])
      .filter((s) => s.unidadesDisponibles <= 0)
      .map((s) => s.grupoSanguineo)
  );

  protected readonly hayAlertasPrioritarias = computed(() => {
    const m = this.metricas();
    if (!m) return false;
    return (
      this.gruposSinStock().length > 0 ||
      m.unidadesProximasACaducar7d > 0 ||
      this.buscandoDonantesCount() > 0
    );
  });

  private readonly maxStockDisponible = computed(() => {
    const stocks = (this.metricas()?.stockPorTipoSangre ?? []).map((s) => s.unidadesDisponibles);
    return Math.max(8, ...stocks);
  });

  ngOnInit(): void {
    this.cargarDashboard();
  }

  cargarDashboard(): void {
    this.apiError.set(null);
    if (!this.primeraCargaCompletada()) {
      this.cargandoInicial.set(true);
    } else {
      this.actualizando.set(true);
    }

    this.reportesService.obtenerDashboard().subscribe({
      next: (data) => {
        this.primeraCargaCompletada.set(true);
        this.cargandoInicial.set(false);
        this.actualizando.set(false);
        this.metricas.set(data);
      },
      error: (err) => {
        this.primeraCargaCompletada.set(true);
        this.cargandoInicial.set(false);
        this.actualizando.set(false);
        this.apiError.set(extractApiError(err));
      },
    });
  }

  barPercentage(item: StockPorGrupoKPI): number {
    if (item.unidadesDisponibles <= 0) return 0;
    return Math.min(
      100,
      Math.max(10, Math.round((item.unidadesDisponibles / this.maxStockDisponible()) * 100))
    );
  }

  formatErrorText(err: ExtractedError): string {
    return err.detalle ? `${err.mensaje}. ${err.detalle}` : err.mensaje;
  }

  private cantidadPorEstado(estado: string): number {
    const found = (this.metricas()?.emergenciasPorEstado ?? []).find((e) => e.estado === estado);
    return found?.cantidad ?? 0;
  }

  private toneForEstado(estado: string): IndicatorTone {
    switch (estado) {
      case 'Reservada':
        return 'ink';
      case 'En Espera de Donantes':
        return 'critical';
      case 'Atendida':
        return 'ok';
      default:
        return 'neutral';
    }
  }
}
