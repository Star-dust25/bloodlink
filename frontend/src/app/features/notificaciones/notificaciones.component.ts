import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  Notificacion,
  VerificacionCaducidadResponse,
} from '../../core/models/notificacion.model';
import { AuthService } from '../../core/services/auth.service';
import { NotificacionesService } from '../../core/services/notificaciones.service';
import { ExtractedError, extractApiError } from '../../core/utils/error.util';
import {
  formatCanalNotificacion,
  formatDestinatarioNotificacion,
  formatFechaCorta,
  formatFechaLegible,
  formatMensajeNotificacion,
  formatTipoNotificacion,
  toneForNotificacion,
} from '../../core/utils/label.util';
import {
  DynamicColumnConfig,
  MAX_DYNAMIC_COL_WIDTH,
  buildPaginationItems,
  computeDropEdge,
  createColumnDragGhost,
  loadStoredColumns,
  readStorageKey,
  removeStorageKey,
  saveStorageKey,
  saveStoredColumns,
} from '../../core/utils/table-columns.util';
import {
  CustomSelectComponent,
  SelectOption,
} from '../../shared/ui/custom-select/custom-select.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { StatusIndicatorComponent } from '../../shared/ui/status-indicator/status-indicator.component';
import { SuccessModalComponent } from '../../shared/ui/success-modal/success-modal.component';

type VistaModo = 'tabla' | 'tarjetas';
type NotifColumnaId = 'tipo' | 'medio' | 'destinatario' | 'mensaje' | 'fecha';
type CanalFiltro = '' | 'ALERTA_PANEL' | 'EMAIL' | 'SMS';
type TipoFiltro = '' | 'VENCIMIENTO' | 'CONVOCATORIA' | 'STOCK_CRITICO' | 'EMERGENCIA' | 'INVENTARIO';

const STORAGE_VIEW_KEY = 'bloodlink_notificaciones_view';
const STORAGE_COLS_KEY = 'bloodlink_notificaciones_cols_v1';

const DEFAULT_COLUMNS: readonly DynamicColumnConfig<NotifColumnaId>[] = [
  { id: 'tipo', label: 'Tipo de aviso', width: 200, minWidth: 155 },
  { id: 'medio', label: 'Medio', width: 145, minWidth: 115 },
  { id: 'destinatario', label: 'Destinatario', width: 235, minWidth: 165 },
  { id: 'mensaje', label: 'Detalle', width: 360, minWidth: 220 },
  { id: 'fecha', label: 'Fecha', width: 155, minWidth: 130 },
];

const MEDIOS_FILTRO: ReadonlyArray<{ value: CanalFiltro; label: string }> = [
  { value: '', label: 'Todos' },
  { value: 'ALERTA_PANEL', label: 'Sistema' },
  { value: 'EMAIL', label: 'Correo' },
  { value: 'SMS', label: 'SMS' },
];

const TIPO_SELECT_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'Todos los tipos' },
  { value: 'VENCIMIENTO', label: 'Vencimientos' },
  { value: 'CONVOCATORIA', label: 'Convocatorias' },
  { value: 'STOCK_CRITICO', label: 'Stock crítico' },
  { value: 'EMERGENCIA', label: 'Emergencias' },
  { value: 'INVENTARIO', label: 'Movimientos de bolsa' },
];

const PAGE_SIZE_OPTIONS: readonly SelectOption[] = [
  { value: '5', label: '5' },
  { value: '10', label: '10' },
  { value: '20', label: '20' },
  { value: '50', label: '50' },
];

const SKELETON_ROWS = [0, 1, 2];
const SKELETON_CARDS = [0, 1, 2, 3, 4, 5];

@Component({
  selector: 'app-notificaciones',
  standalone: true,
  imports: [
    PageHeaderComponent,
    StatusIndicatorComponent,
    CustomSelectComponent,
    SuccessModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Alertas y avisos">
      @if (puedeEjecutarJob()) {
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="ejecutandoJob()"
          (click)="verificarCaducidad()"
        >
          {{ ejecutandoJob() ? 'Revisando...' : 'Revisar vencimientos' }}
        </button>
      }
    </app-page-header>

    @if (apiError(); as err) {
      <div class="inline-error-row">
        <p class="field-error" role="alert">{{ formatErrorText(err) }}</p>
        <button type="button" class="btn-retry" (click)="cargarNotificaciones()">Reintentar</button>
      </div>
    }

    <section class="emerg-toolbar" aria-label="Controles de búsqueda y filtros">
      <div class="emerg-toolbar-top">
        <div class="code-search-wrap">
          <span class="code-search-icon" aria-hidden="true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
              <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2.1" />
              <path d="M20 20L16.2 16.2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" />
            </svg>
          </span>
          <input
            type="search"
            class="code-search-input"
            placeholder="Buscar por unidad, hospital o mensaje..."
            aria-label="Buscar avisos"
            [value]="busqueda()"
            (input)="onBusquedaChange($any($event.target).value)"
          />
          @if (busqueda()) {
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

        <div class="emerg-toolbar-utils">
          @if (vistaActual() === 'tabla' && columnasModificadas()) {
            <button
              type="button"
              class="btn-reset-cols"
              (click)="restablecerColumnas()"
            >
              Restablecer columnas
            </button>
          }

          <div class="view-segmented" role="group" aria-label="Modo de visualización">
            <button
              type="button"
              class="view-seg-btn"
              [class.active]="vistaActual() === 'tabla'"
              [attr.aria-pressed]="vistaActual() === 'tabla'"
              (click)="cambiarVista('tabla')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M3 6H21M3 12H21M3 18H21" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" />
              </svg>
              <span>Tabla</span>
            </button>
            <button
              type="button"
              class="view-seg-btn"
              [class.active]="vistaActual() === 'tarjetas'"
              [attr.aria-pressed]="vistaActual() === 'tarjetas'"
              (click)="cambiarVista('tarjetas')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" />
                <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" />
                <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" />
                <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" />
              </svg>
              <span>Tarjetas</span>
            </button>
          </div>

          <button
            type="button"
            class="btn-refresh"
            [disabled]="ocupada()"
            (click)="cargarNotificaciones()"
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
        </div>
      </div>

      <div class="emerg-toolbar-bottom">
        <div class="inv-bolsas-filters">
          <div class="pill-tablist" role="tablist" aria-label="Filtrar por medio de envío">
            @for (med of mediosFiltro; track med.value) {
              <button
                type="button"
                role="tab"
                class="filter-pill filter-pill-sm"
                [class.active]="canalFiltro() === med.value"
                [attr.aria-selected]="canalFiltro() === med.value"
                (click)="seleccionarCanal(med.value)"
              >
                {{ med.label }}
              </button>
            }
          </div>

          <span class="inv-filter-divider" aria-hidden="true"></span>

          <app-custom-select
            [options]="tipoSelectOptions"
            [value]="tipoFiltro()"
            ariaLabel="Filtrar por tipo de aviso"
            [compact]="true"
            (valueChange)="seleccionarTipo($event)"
          />
        </div>

        @if (!cargandoInicial()) {
          <span class="emerg-count-summary tabular">{{ resumenConteo() }}</span>
        }
      </div>
    </section>

    @if (vistaActual() === 'tabla') {
      <div class="emerg-card">
        <div class="emerg-table-scroll">
          <table class="emerg-table tabular">
            <colgroup>
              @for (col of columnas(); track col.id) {
                <col [style.width.px]="col.width" />
              }
            </colgroup>
            <thead>
              <tr>
                @for (col of columnas(); track col.id; let isLast = $last) {
                  <th
                    [attr.draggable]="resizingColId() === col.id ? 'false' : 'true'"
                    [class.col-resizing-th]="resizingColId() === col.id"
                    [class.col-dragging]="draggedColId() === col.id"
                    [class.col-drop-th]="dropEdge(col.id) !== null"
                    [class.col-drop-before]="dropEdge(col.id) === 'before'"
                    [class.col-drop-after]="dropEdge(col.id) === 'after'"
                    (dragstart)="onColDragStart($event, col.id)"
                    (dragover)="onColDragOver($event, col.id)"
                    (dragleave)="onColDragLeave(col.id)"
                    (drop)="onColDrop($event, col.id)"
                    (dragend)="onColDragEnd()"
                  >
                    <div class="th-inner">
                      <svg
                        class="th-grip"
                        width="10"
                        height="14"
                        viewBox="0 0 10 14"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <circle cx="2.5" cy="3" r="1.2" />
                        <circle cx="7.5" cy="3" r="1.2" />
                        <circle cx="2.5" cy="7" r="1.2" />
                        <circle cx="7.5" cy="7" r="1.2" />
                        <circle cx="2.5" cy="11" r="1.2" />
                        <circle cx="7.5" cy="11" r="1.2" />
                      </svg>
                      <button
                        type="button"
                        class="th-label-btn"
                        (click)="alternarOrden(col.id)"
                      >
                        <span>{{ col.label }}</span>
                        @if (ordenColumna() === col.id) {
                          <svg
                            class="sort-chevron"
                            [class.desc]="ordenDireccion() === 'desc'"
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path d="M6 15L12 9L18 15" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
                          </svg>
                        }
                      </button>
                    </div>
                    @if (!isLast) {
                      <div
                        class="col-resizer"
                        [class.resizing]="resizingColId() === col.id"
                        title="Arrastra para ajustar el ancho (doble clic para restablecer)"
                        aria-hidden="true"
                        (pointerdown)="onResizeStart($event, col)"
                        (dblclick)="restablecerAnchoColumna($event, col.id)"
                        (click)="$event.stopPropagation()"
                      >
                        <span class="resizer-bar"></span>
                        <svg
                          class="resizer-chevrons"
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          aria-hidden="true"
                        >
                          <path d="M7 8L3 12L7 16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                          <path d="M17 8L21 12L17 16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                        </svg>
                      </div>
                    }
                  </th>
                }
              </tr>
            </thead>
            <tbody [class.tbody-refreshing]="actualizando()">
              @if (cargandoInicial()) {
                @for (row of skeletonRows; track row) {
                  <tr>
                    @for (col of columnas(); track col.id) {
                      <td
                        [class.col-resizing-td]="resizingColId() === col.id"
                        [class.col-dragging]="draggedColId() === col.id"
                        [class.col-drop-before]="dropEdge(col.id) === 'before'"
                        [class.col-drop-after]="dropEdge(col.id) === 'after'"
                      >
                        @switch (col.id) {
                          @case ('tipo') {
                            <div class="skel-row-inline">
                              <span class="skeleton" style="width: 10px; height: 10px; flex-shrink: 0;"></span>
                              <span class="skeleton" style="width: 112px; height: 16px;"></span>
                            </div>
                          }
                          @case ('medio') {
                            <span class="skeleton" style="width: 66px; height: 22px;"></span>
                          }
                          @case ('destinatario') {
                            <span class="skeleton" style="width: 78%; height: 16px;"></span>
                          }
                          @case ('mensaje') {
                            <div class="skel-stack">
                              <span class="skeleton" style="width: 92%; height: 14px;"></span>
                              <span class="skeleton" style="width: 64%; height: 14px;"></span>
                            </div>
                          }
                          @case ('fecha') {
                            <span class="skeleton" style="width: 98px; height: 15px;"></span>
                          }
                        }
                      </td>
                    }
                  </tr>
                }
              } @else if (notificacionesPaginadas().length === 0) {
                <tr class="table-state-row">
                  <td [attr.colspan]="columnas().length">
                    <p class="table-empty-text">{{ textoEstadoVacio() }}</p>
                  </td>
                </tr>
              } @else {
                @for (n of notificacionesPaginadas(); track n.id) {
                  <tr>
                    @for (col of columnas(); track col.id) {
                      <td
                        [class.col-resizing-td]="resizingColId() === col.id"
                        [class.col-dragging]="draggedColId() === col.id"
                        [class.col-drop-before]="dropEdge(col.id) === 'before'"
                        [class.col-drop-after]="dropEdge(col.id) === 'after'"
                      >
                        @switch (col.id) {
                          @case ('tipo') {
                            <app-status-indicator
                              [tone]="toneForAviso(n)"
                              [label]="formatTipo(n)"
                            />
                          }
                          @case ('medio') {
                            <span class="notif-medio-pill">{{ formatCanal(n.canal) }}</span>
                          }
                          @case ('destinatario') {
                            <span class="cell-primary cell-ellipsis" style="display: block;">
                              {{ formatDestinatario(n.destinatario) }}
                            </span>
                          }
                          @case ('mensaje') {
                            <span class="notif-msg-cell">{{ formatMensaje(n.mensaje) }}</span>
                          }
                          @case ('fecha') {
                            <span
                              class="date-cell tabular"
                              [attr.title]="formatFechaCompleta(n.timestamp)"
                            >
                              {{ formatFechaTabla(n.timestamp) }}
                            </span>
                          }
                        }
                      </td>
                    }
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>

        @if (!cargandoInicial() && totalFiltradas() > 0) {
          <div class="emerg-pagination">
            <div class="page-size-control">
              <span>Mostrar</span>
              <app-custom-select
                [options]="pageSizeOptions"
                [value]="filasPorPagina().toString()"
                ariaLabel="Avisos por página"
                placement="top"
                [compact]="true"
                (valueChange)="cambiarFilasPorPagina($event)"
              />
            </div>

            <nav class="page-nav" aria-label="Paginación de avisos">
              <button
                type="button"
                class="page-btn"
                [disabled]="paginaSegura() <= 1"
                (click)="irAPagina(paginaSegura() - 1)"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <span>Anterior</span>
              </button>

              @for (item of paginasVisibles(); track $index) {
                @if (item === 'ellipsis') {
                  <span class="page-ellipsis" aria-hidden="true">...</span>
                } @else {
                  <button
                    type="button"
                    class="page-btn tabular"
                    [class.active]="item === paginaSegura()"
                    [attr.aria-current]="item === paginaSegura() ? 'page' : null"
                    (click)="irAPagina(item)"
                  >
                    {{ item }}
                  </button>
                }
              }

              <button
                type="button"
                class="page-btn"
                [disabled]="paginaSegura() >= totalPaginas()"
                (click)="irAPagina(paginaSegura() + 1)"
              >
                <span>Siguiente</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M9 18L15 12L9 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
            </nav>
          </div>
        }
      </div>
    } @else {
      @if (cargandoInicial()) {
        <div class="notif-cards-grid">
          @for (card of skeletonCards; track card) {
            <div class="notif-grid-card">
              <div class="grid-card-head">
                <span class="skeleton" style="width: 120px; height: 16px;"></span>
                <span class="skeleton" style="width: 64px; height: 22px;"></span>
              </div>
              <div class="notif-card-body">
                <span class="skeleton" style="width: 65%; height: 17px;"></span>
                <span class="skeleton" style="width: 100%; height: 14px;"></span>
                <span class="skeleton" style="width: 80%; height: 14px;"></span>
              </div>
              <span class="skeleton" style="width: 140px; height: 14px;"></span>
            </div>
          }
        </div>
      } @else if (notificacionesPaginadas().length === 0) {
        <div class="cards-empty-card">
          <p class="table-empty-text">{{ textoEstadoVacio() }}</p>
        </div>
      } @else {
        <div class="notif-cards-grid" [class.tbody-refreshing]="actualizando()">
          @for (n of notificacionesPaginadas(); track n.id) {
            <article class="notif-grid-card">
              <div class="grid-card-head">
                <app-status-indicator
                  [tone]="toneForAviso(n)"
                  [label]="formatTipo(n)"
                />
                <span class="notif-medio-pill">{{ formatCanal(n.canal) }}</span>
              </div>

              <div class="notif-card-body">
                <div class="notif-card-dest">{{ formatDestinatario(n.destinatario) }}</div>
                <p class="notif-card-msg">{{ formatMensaje(n.mensaje) }}</p>
              </div>

              <div class="grid-card-foot">
                <span class="date-cell tabular">{{ formatFechaCompleta(n.timestamp) }}</span>
              </div>
            </article>
          }
        </div>

        <div class="emerg-pagination emerg-pagination-standalone">
          <div class="page-size-control">
            <span>Mostrar</span>
            <app-custom-select
              [options]="pageSizeOptions"
              [value]="filasPorPagina().toString()"
              ariaLabel="Avisos por página"
              placement="top"
              [compact]="true"
              (valueChange)="cambiarFilasPorPagina($event)"
            />
          </div>

          <nav class="page-nav" aria-label="Paginación de avisos">
            <button
              type="button"
              class="page-btn"
              [disabled]="paginaSegura() <= 1"
              (click)="irAPagina(paginaSegura() - 1)"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span>Anterior</span>
            </button>

            @for (item of paginasVisibles(); track $index) {
              @if (item === 'ellipsis') {
                <span class="page-ellipsis" aria-hidden="true">...</span>
              } @else {
                <button
                  type="button"
                  class="page-btn tabular"
                  [class.active]="item === paginaSegura()"
                  [attr.aria-current]="item === paginaSegura() ? 'page' : null"
                  (click)="irAPagina(item)"
                >
                  {{ item }}
                </button>
              }
            }

            <button
              type="button"
              class="page-btn"
              [disabled]="paginaSegura() >= totalPaginas()"
              (click)="irAPagina(paginaSegura() + 1)"
            >
              <span>Siguiente</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M9 18L15 12L9 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </nav>
        </div>
      }
    }

    <app-success-modal
      [open]="modalExitoAbierto()"
      [title]="modalExitoTitulo()"
      [message]="modalExitoMensaje()"
      tone="turquoise"
      (closed)="cerrarModalExito()"
    />
  `,
})
export class NotificacionesComponent implements OnInit {
  private readonly notificacionesService = inject(NotificacionesService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly mediosFiltro = MEDIOS_FILTRO;
  protected readonly tipoSelectOptions = TIPO_SELECT_OPTIONS;
  protected readonly pageSizeOptions = PAGE_SIZE_OPTIONS;
  protected readonly skeletonRows = SKELETON_ROWS;
  protected readonly skeletonCards = SKELETON_CARDS;

  protected readonly puedeEjecutarJob = computed(() =>
    this.authService.hasRole(['PERSONAL_BANCO', 'COORDINADOR'])
  );

  protected readonly notificaciones = signal<Notificacion[]>([]);
  private readonly primeraCargaCompletada = signal(false);
  protected readonly cargandoInicial = signal(false);
  protected readonly actualizando = signal(false);
  protected readonly ocupada = computed(() => this.cargandoInicial() || this.actualizando());
  protected readonly ejecutandoJob = signal(false);
  protected readonly apiError = signal<ExtractedError | null>(null);

  // Modal de resultado de verificación
  protected readonly modalExitoAbierto = signal(false);
  protected readonly modalExitoTitulo = signal('Revisión completada');
  protected readonly modalExitoMensaje = signal('');

  // Controles de visualización y filtros
  protected readonly vistaActual = signal<VistaModo>(this.cargarVistaInicial());
  protected readonly canalFiltro = signal<CanalFiltro>('');
  protected readonly tipoFiltro = signal<TipoFiltro>('');
  protected readonly busqueda = signal('');

  // Tabla dinámica
  protected readonly columnas = signal<DynamicColumnConfig<NotifColumnaId>[]>(
    loadStoredColumns(STORAGE_COLS_KEY, DEFAULT_COLUMNS)
  );
  protected readonly ordenColumna = signal<NotifColumnaId | null>('fecha');
  protected readonly ordenDireccion = signal<'asc' | 'desc'>('desc');
  protected readonly filasPorPagina = signal<number>(10);
  protected readonly paginaActual = signal<number>(1);

  protected readonly draggedColId = signal<NotifColumnaId | null>(null);
  protected readonly dropTargetColId = signal<NotifColumnaId | null>(null);
  protected readonly resizingColId = signal<NotifColumnaId | null>(null);

  private activeResizeCleanup: (() => void) | null = null;

  protected readonly columnasModificadas = computed(() => {
    const actual = this.columnas();
    if (actual.length !== DEFAULT_COLUMNS.length) return true;
    return actual.some((col, idx) => {
      const def = DEFAULT_COLUMNS[idx];
      return col.id !== def.id || col.width !== def.width;
    });
  });

  protected readonly notificacionesFiltradas = computed(() => {
    let lista = this.notificaciones();
    const canal = this.canalFiltro();
    const tipo = this.tipoFiltro();
    const term = this.busqueda().trim().toLowerCase();

    if (canal) {
      lista = lista.filter((n) => n.canal === canal);
    }

    if (tipo) {
      lista = lista.filter((n) => this.categoriaTipo(n) === tipo);
    }

    if (term) {
      lista = lista.filter((n) => {
        const msgFmt = formatMensajeNotificacion(n.mensaje).toLowerCase();
        const destFmt = formatDestinatarioNotificacion(n.destinatario).toLowerCase();
        const tipoFmt = formatTipoNotificacion(n).toLowerCase();
        return (
          msgFmt.includes(term) ||
          destFmt.includes(term) ||
          tipoFmt.includes(term) ||
          (n.mensaje || '').toLowerCase().includes(term)
        );
      });
    }

    return lista;
  });

  protected readonly notificacionesOrdenadas = computed(() => {
    const lista = [...this.notificacionesFiltradas()];
    const col = this.ordenColumna();
    if (!col) return lista;
    const factor = this.ordenDireccion() === 'asc' ? 1 : -1;
    lista.sort((a, b) => this.compararNotificaciones(a, b, col) * factor);
    return lista;
  });

  protected readonly totalFiltradas = computed(() => this.notificacionesOrdenadas().length);

  protected readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.totalFiltradas() / this.filasPorPagina()))
  );

  protected readonly paginaSegura = computed(() =>
    Math.min(Math.max(1, this.paginaActual()), this.totalPaginas())
  );

  protected readonly notificacionesPaginadas = computed(() => {
    const pageSize = this.filasPorPagina();
    const start = (this.paginaSegura() - 1) * pageSize;
    return this.notificacionesOrdenadas().slice(start, start + pageSize);
  });

  protected readonly resumenConteo = computed(() => {
    const total = this.totalFiltradas();
    if (total === 0) return '0 avisos';
    const pageSize = this.filasPorPagina();
    const start = (this.paginaSegura() - 1) * pageSize + 1;
    const end = Math.min(total, start + pageSize - 1);
    return `${start}–${end} de ${total} ${total === 1 ? 'aviso' : 'avisos'}`;
  });

  protected readonly paginasVisibles = computed(() =>
    buildPaginationItems(this.paginaSegura(), this.totalPaginas())
  );

  protected readonly textoEstadoVacio = computed(() => {
    if (this.notificaciones().length === 0) {
      return 'Aún no hay avisos registrados.';
    }
    return 'No se encontraron avisos con los filtros aplicados.';
  });

  protected readonly formatCanal = formatCanalNotificacion;
  protected readonly formatDestinatario = formatDestinatarioNotificacion;
  protected readonly formatMensaje = formatMensajeNotificacion;
  protected readonly formatTipo = formatTipoNotificacion;
  protected readonly toneForAviso = toneForNotificacion;
  protected readonly formatFechaTabla = formatFechaCorta;
  protected readonly formatFechaCompleta = formatFechaLegible;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.activeResizeCleanup?.();
    });
  }

  ngOnInit(): void {
    this.cargarNotificaciones();
  }

  cargarNotificaciones(): void {
    this.apiError.set(null);
    if (!this.primeraCargaCompletada()) {
      this.cargandoInicial.set(true);
    } else {
      this.actualizando.set(true);
    }

    this.notificacionesService.listarNotificaciones(undefined, 100).subscribe({
      next: (list) => {
        this.primeraCargaCompletada.set(true);
        this.cargandoInicial.set(false);
        this.actualizando.set(false);
        this.notificaciones.set(list);
      },
      error: (err) => {
        this.primeraCargaCompletada.set(true);
        this.cargandoInicial.set(false);
        this.actualizando.set(false);
        this.apiError.set(extractApiError(err));
      },
    });
  }

  verificarCaducidad(): void {
    this.ejecutandoJob.set(true);
    this.apiError.set(null);

    this.notificacionesService.ejecutarVerificacionCaducidad().subscribe({
      next: (res: VerificacionCaducidadResponse) => {
        this.ejecutandoJob.set(false);
        this.modalExitoTitulo.set('Revisión completada');

        const marcadas = res.unidadesMarcadasVencidas ?? 0;
        const alertas = res.alertasPublicadas ?? 0;

        if (marcadas > 0 && alertas > 0) {
          const verboUnidad = marcadas === 1 ? 'Se marcó' : 'Se marcaron';
          const unidadTxt =
            marcadas === 1 ? '1 unidad como vencida' : `${marcadas} unidades como vencidas`;
          const alertaTxt =
            alertas === 1 ? 'se emitió 1 alerta nueva' : `se emitieron ${alertas} alertas nuevas`;
          this.modalExitoMensaje.set(`${verboUnidad} ${unidadTxt} y ${alertaTxt}.`);
        } else if (marcadas > 0) {
          const verboUnidad = marcadas === 1 ? 'Se marcó' : 'Se marcaron';
          const unidadTxt =
            marcadas === 1 ? '1 unidad como vencida' : `${marcadas} unidades como vencidas`;
          this.modalExitoMensaje.set(`${verboUnidad} ${unidadTxt}.`);
        } else if (alertas > 0) {
          const verboAlerta = alertas === 1 ? 'Se emitió' : 'Se emitieron';
          const alertaTxt =
            alertas === 1
              ? '1 alerta preventiva de unidad próxima a vencer'
              : `${alertas} alertas preventivas de unidades próximas a vencer`;
          this.modalExitoMensaje.set(`${verboAlerta} ${alertaTxt}.`);
        } else {
          this.modalExitoMensaje.set(
            'Todo está al día. No se encontraron nuevas unidades vencidas ni alertas pendientes.'
          );
        }

        this.modalExitoAbierto.set(true);
        this.cargarNotificaciones();
      },
      error: (err) => {
        this.ejecutandoJob.set(false);
        this.apiError.set(extractApiError(err));
      },
    });
  }

  cerrarModalExito(): void {
    this.modalExitoAbierto.set(false);
  }

  cambiarVista(modo: VistaModo): void {
    this.vistaActual.set(modo);
    saveStorageKey(STORAGE_VIEW_KEY, modo);
  }

  onBusquedaChange(valor: string): void {
    this.busqueda.set(valor ?? '');
    this.paginaActual.set(1);
  }

  limpiarBusqueda(): void {
    this.busqueda.set('');
    this.paginaActual.set(1);
  }

  seleccionarCanal(canal: CanalFiltro): void {
    this.canalFiltro.set(canal);
    this.paginaActual.set(1);
  }

  seleccionarTipo(valor: string): void {
    this.tipoFiltro.set((valor || '') as TipoFiltro);
    this.paginaActual.set(1);
  }

  cambiarFilasPorPagina(valorStr: string): void {
    const n = Number.parseInt(valorStr, 10);
    if (!Number.isFinite(n) || n <= 0) return;
    this.filasPorPagina.set(n);
    this.paginaActual.set(1);
  }

  irAPagina(pagina: number): void {
    this.paginaActual.set(Math.min(Math.max(1, pagina), this.totalPaginas()));
  }

  alternarOrden(colId: NotifColumnaId): void {
    if (this.ordenColumna() === colId) {
      this.ordenDireccion.update((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    } else {
      this.ordenColumna.set(colId);
      this.ordenDireccion.set('asc');
    }
    this.paginaActual.set(1);
  }

  restablecerColumnas(): void {
    this.columnas.set(DEFAULT_COLUMNS.map((c) => ({ ...c })));
    removeStorageKey(STORAGE_COLS_KEY);
  }

  restablecerAnchoColumna(event: MouseEvent, colId: NotifColumnaId): void {
    event.preventDefault();
    event.stopPropagation();
    const def = DEFAULT_COLUMNS.find((c) => c.id === colId);
    if (!def) return;

    const updated = this.columnas().map((c) =>
      c.id === colId ? { ...c, width: def.width } : c
    );
    this.columnas.set(updated);

    if (this.columnasModificadas()) {
      saveStoredColumns(STORAGE_COLS_KEY, updated);
    } else {
      removeStorageKey(STORAGE_COLS_KEY);
    }
  }

  dropEdge(targetColId: NotifColumnaId): 'before' | 'after' | null {
    return computeDropEdge(
      this.columnas(),
      this.draggedColId(),
      this.dropTargetColId(),
      targetColId
    );
  }

  onColDragStart(event: DragEvent, colId: NotifColumnaId): void {
    if (this.resizingColId()) {
      event.preventDefault();
      return;
    }
    this.draggedColId.set(colId);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', colId);
      if (typeof document !== 'undefined' && typeof event.dataTransfer.setDragImage === 'function') {
        const col = this.columnas().find((c) => c.id === colId);
        const ghost = createColumnDragGhost(col?.label ?? colId);
        document.body.appendChild(ghost);
        event.dataTransfer.setDragImage(ghost, 24, 18);
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => ghost.remove());
        } else {
          ghost.remove();
        }
      }
    }
  }

  onColDragOver(event: DragEvent, colId: NotifColumnaId): void {
    if (!this.draggedColId()) return;
    event.preventDefault();
    if (this.dropTargetColId() !== colId) {
      this.dropTargetColId.set(colId);
    }
  }

  onColDragLeave(colId: NotifColumnaId): void {
    if (this.dropTargetColId() === colId) {
      this.dropTargetColId.set(null);
    }
  }

  onColDrop(event: DragEvent, targetColId: NotifColumnaId): void {
    event.preventDefault();
    const sourceId = this.draggedColId();
    this.draggedColId.set(null);
    this.dropTargetColId.set(null);

    if (!sourceId || sourceId === targetColId) return;

    const current = [...this.columnas()];
    const fromIdx = current.findIndex((c) => c.id === sourceId);
    const toIdx = current.findIndex((c) => c.id === targetColId);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = current.splice(fromIdx, 1);
    current.splice(toIdx, 0, moved);
    this.columnas.set(current);
    saveStoredColumns(STORAGE_COLS_KEY, current);
  }

  onColDragEnd(): void {
    this.draggedColId.set(null);
    this.dropTargetColId.set(null);
  }

  onResizeStart(event: PointerEvent, col: DynamicColumnConfig<NotifColumnaId>): void {
    event.preventDefault();
    event.stopPropagation();

    this.activeResizeCleanup?.();

    const startX = event.clientX;
    const startWidth = col.width;
    this.resizingColId.set(col.id);

    if (typeof document !== 'undefined') {
      document.body.classList.add('col-resizing-active');
    }

    const onPointerMove = (moveEvt: PointerEvent) => {
      const delta = moveEvt.clientX - startX;
      const clamped = Math.min(
        MAX_DYNAMIC_COL_WIDTH,
        Math.max(col.minWidth, Math.round(startWidth + delta))
      );
      this.columnas.update((cols) =>
        cols.map((c) => (c.id === col.id ? { ...c, width: clamped } : c))
      );
    };

    const cleanup = () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
      }
      if (typeof document !== 'undefined') {
        document.body.classList.remove('col-resizing-active');
      }
      this.resizingColId.set(null);
      this.activeResizeCleanup = null;
    };

    const onPointerUp = () => {
      cleanup();
      saveStoredColumns(STORAGE_COLS_KEY, this.columnas());
    };

    this.activeResizeCleanup = cleanup;

    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    }
  }

  formatErrorText(err: ExtractedError): string {
    return err.detalle ? `${err.mensaje}. ${err.detalle}` : err.mensaje;
  }

  private categoriaTipo(n: Notificacion): TipoFiltro {
    switch (n.evento) {
      case 'UnidadProximaACaducar':
        return 'VENCIMIENTO';
      case 'StockCriticoDetectado':
        if (n.canal === 'SMS' || n.canal === 'EMAIL' || /Estimado\(a\)/i.test(n.mensaje ?? '')) {
          return 'CONVOCATORIA';
        }
        return 'STOCK_CRITICO';
      case 'EmergenciaReservada':
      case 'SolicitudCancelada':
        return 'EMERGENCIA';
      case 'UnidadRegistrada':
      case 'EstadoUnidadActualizado':
        return 'INVENTARIO';
      default:
        return '';
    }
  }

  private compararNotificaciones(a: Notificacion, b: Notificacion, col: NotifColumnaId): number {
    switch (col) {
      case 'tipo':
        return formatTipoNotificacion(a).localeCompare(formatTipoNotificacion(b));
      case 'medio':
        return formatCanalNotificacion(a.canal).localeCompare(formatCanalNotificacion(b.canal));
      case 'destinatario':
        return formatDestinatarioNotificacion(a.destinatario).localeCompare(
          formatDestinatarioNotificacion(b.destinatario)
        );
      case 'mensaje':
        return formatMensajeNotificacion(a.mensaje).localeCompare(
          formatMensajeNotificacion(b.mensaje)
        );
      case 'fecha': {
        const tA = new Date(a.timestamp || 0).getTime() || 0;
        const tB = new Date(b.timestamp || 0).getTime() || 0;
        return tA - tB;
      }
    }
  }

  private cargarVistaInicial(): VistaModo {
    return readStorageKey(STORAGE_VIEW_KEY) === 'tarjetas' ? 'tarjetas' : 'tabla';
  }
}
