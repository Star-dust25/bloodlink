import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { EmergenciaMatchingResponseDTO, EstadoSolicitud } from '../../core/models/emergencia.model';
import { AuthService } from '../../core/services/auth.service';
import { EmergenciasService } from '../../core/services/emergencias.service';
import { ExtractedError, extractApiError } from '../../core/utils/error.util';
import {
  formatEstadoSolicitud,
  formatFechaCorta,
  formatHospital,
  formatOrigenAsignacion,
  formatUrgencia,
} from '../../core/utils/label.util';
import { CustomSelectComponent, SelectOption } from '../../shared/ui/custom-select/custom-select.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { IndicatorTone, StatusIndicatorComponent } from '../../shared/ui/status-indicator/status-indicator.component';

export type ColumnaId = 'codigo' | 'grupo' | 'origen' | 'prioridad' | 'estado' | 'fecha';
export type VistaModo = 'tabla' | 'tarjetas';

export interface ColumnaEmergenciaConfig {
  id: ColumnaId;
  label: string;
  width: number;
  minWidth: number;
}

interface FiltroEstadoOption {
  label: string;
  value: string;
}

const FILTROS_ESTADO: readonly FiltroEstadoOption[] = [
  { label: 'Todas', value: '' },
  { label: 'Reservadas', value: 'Reservada' },
  { label: 'Buscando donantes', value: 'En Espera de Donantes' },
  { label: 'Atendidas', value: 'Atendida' },
  { label: 'Canceladas', value: 'Cancelada' },
] as const;

const DEFAULT_COLUMNS: readonly ColumnaEmergenciaConfig[] = [
  { id: 'codigo', label: 'Código', width: 190, minWidth: 150 },
  { id: 'grupo', label: 'Grupo', width: 110, minWidth: 95 },
  { id: 'origen', label: 'Origen / Asignación', width: 270, minWidth: 180 },
  { id: 'prioridad', label: 'Prioridad', width: 165, minWidth: 130 },
  { id: 'estado', label: 'Estado', width: 185, minWidth: 145 },
  { id: 'fecha', label: 'Fecha', width: 155, minWidth: 130 },
] as const;

const PAGE_SIZE_OPTIONS: readonly SelectOption[] = [
  { value: '5', label: '5' },
  { value: '10', label: '10' },
  { value: '20', label: '20' },
  { value: '50', label: '50' },
] as const;

const STORAGE_VIEW_KEY = 'bloodlink_emergencias_view';
const STORAGE_COLS_KEY = 'bloodlink_emergencias_cols_v1';
const MAX_COL_WIDTH = 460;
const SKELETON_ROWS = [1, 2, 3] as const;
const SKELETON_CARDS = [1, 2, 3, 4, 5, 6] as const;

@Component({
  selector: 'app-emergencias-list',
  standalone: true,
  imports: [
    RouterLink,
    PageHeaderComponent,
    StatusIndicatorComponent,
    CustomSelectComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Emergencias">
      @if (esMedico()) {
        <a routerLink="/emergencias/nueva" class="btn btn-primary">
          Nueva solicitud
        </a>
      }
    </app-page-header>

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
            class="code-search-input tabular"
            placeholder="Buscar por código..."
            aria-label="Buscar solicitud por código"
            [value]="busquedaCodigo()"
            (input)="onBusquedaChange($any($event.target).value)"
          />
          @if (busquedaCodigo()) {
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
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="3" stroke="currentColor" stroke-width="2" />
                <path d="M3 10H21M9 10V19" stroke="currentColor" stroke-width="2" />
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
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="3" y="4" width="8" height="7" rx="2" stroke="currentColor" stroke-width="2" />
                <rect x="13" y="4" width="8" height="7" rx="2" stroke="currentColor" stroke-width="2" />
                <rect x="3" y="13" width="8" height="7" rx="2" stroke="currentColor" stroke-width="2" />
                <rect x="13" y="13" width="8" height="7" rx="2" stroke="currentColor" stroke-width="2" />
              </svg>
              <span>Tarjetas</span>
            </button>
          </div>

          <button
            type="button"
            class="btn-refresh"
            [disabled]="ocupada()"
            (click)="cargarSolicitudes()"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              [class.spin-icon]="ocupada()"
            >
              <path
                d="M20 12A8 8 0 1 1 17.66 6.34M20 4V9H15"
                stroke="currentColor"
                stroke-width="2.1"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span>{{ ocupada() ? 'Actualizando...' : 'Actualizar' }}</span>
          </button>
        </div>
      </div>

      <div class="emerg-toolbar-bottom">
        <div class="pill-tablist" role="tablist" aria-label="Filtrar solicitudes por estado">
          @for (opt of filtrosEstado; track opt.value) {
            <button
              type="button"
              role="tab"
              class="filter-pill"
              [class.active]="estadoFiltro() === opt.value"
              [attr.aria-selected]="estadoFiltro() === opt.value"
              (click)="seleccionarFiltro(opt.value)"
            >
              {{ opt.label }}
            </button>
          }
        </div>

        @if (!cargandoInicial()) {
          <span class="emerg-count-summary tabular">{{ resumenConteo() }}</span>
        }
      </div>
    </section>

    @if (vistaActual() === 'tabla') {
      <div
        class="emerg-card"
        [attr.aria-busy]="ocupada() ? 'true' : null"
        [attr.aria-label]="cargandoInicial() ? 'Cargando emergencias' : null"
      >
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
                          @case ('codigo') {
                            <span class="skeleton" style="width: 145px; height: 16px;"></span>
                          }
                          @case ('grupo') {
                            <div class="skel-stack">
                              <span class="skeleton" style="width: 44px; height: 20px;"></span>
                              <span class="skeleton" style="width: 34px; height: 13px;"></span>
                            </div>
                          }
                          @case ('origen') {
                            <div class="skel-stack">
                              <span class="skeleton" style="width: 75%; height: 16px;"></span>
                              <span class="skeleton" style="width: 52%; height: 13px;"></span>
                            </div>
                          }
                          @case ('prioridad') {
                            <span class="skeleton" style="width: 70%; height: 16px;"></span>
                          }
                          @case ('estado') {
                            <div class="skel-row-inline">
                              <span class="skeleton" style="width: 9px; height: 9px; flex-shrink: 0;"></span>
                              <span class="skeleton" style="width: 78px; height: 16px;"></span>
                            </div>
                          }
                          @case ('fecha') {
                            <span class="skeleton" style="width: 85%; height: 15px;"></span>
                          }
                        }
                      </td>
                    }
                  </tr>
                }
              } @else if (apiError(); as err) {
                <tr class="table-state-row">
                  <td [attr.colspan]="columnas().length">
                    <div class="table-state-inner">
                      <p class="field-error" role="alert">{{ formatErrorText(err) }}</p>
                      <button type="button" class="btn-retry" (click)="cargarSolicitudes()">
                        Reintentar
                      </button>
                    </div>
                  </td>
                </tr>
              } @else if (solicitudesPaginadas().length === 0) {
                <tr class="table-state-row">
                  <td [attr.colspan]="columnas().length">
                    <p class="table-empty-text">{{ textoEstadoVacio() }}</p>
                  </td>
                </tr>
              } @else {
                @for (sol of solicitudesPaginadas(); track sol.solicitudId) {
                  <tr
                    class="clickable-row"
                    tabindex="0"
                    (click)="verDetalle(sol.solicitudId)"
                    (keydown.enter)="verDetalle(sol.solicitudId)"
                  >
                    @for (col of columnas(); track col.id) {
                      <td
                        [class.col-resizing-td]="resizingColId() === col.id"
                        [class.col-dragging]="draggedColId() === col.id"
                        [class.col-drop-before]="dropEdge(col.id) === 'before'"
                        [class.col-drop-after]="dropEdge(col.id) === 'after'"
                      >
                        @switch (col.id) {
                          @case ('codigo') {
                            <span class="code-link-text cell-ellipsis" style="display: block;">{{ sol.solicitudId }}</span>
                          }
                          @case ('grupo') {
                            <div class="blood-group-cell">
                              <span class="blood-main">{{ sol.tipoSangreReq || 'O' }}{{ sol.factorRhReq || '+' }}</span>
                              <span class="blood-qty">{{ sol.cantidadReq ?? 1 }} u.</span>
                            </div>
                          }
                          @case ('origen') {
                            <div class="cell-primary cell-ellipsis">{{ formatHospitalLabel(sol.hospitalOrigenId) }}</div>
                            <div class="cell-sub cell-ellipsis">{{ formatAsignacion(sol) }}</div>
                          }
                          @case ('prioridad') {
                            <span class="priority-label" [class.priority-vital]="sol.urgencia === 'ALTA_VITAL'">
                              {{ formatUrgenciaLabel(sol.urgencia) }}
                            </span>
                          }
                          @case ('estado') {
                            <app-status-indicator
                              [tone]="toneForEstado(sol.estadoSolicitud)"
                              [label]="formatEstado(sol.estadoSolicitud)"
                            />
                          }
                          @case ('fecha') {
                            <span class="date-cell">{{ formatFecha(sol.fechaHora) }}</span>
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

        @if (!cargandoInicial() && !apiError() && totalFiltradas() > 0) {
          <div class="emerg-pagination">
            <div class="page-size-control">
              <span>Mostrar</span>
              <app-custom-select
                [options]="pageSizeOptions"
                [value]="filasPorPagina().toString()"
                ariaLabel="Solicitudes por página"
                placement="top"
                [compact]="true"
                (valueChange)="cambiarFilasPorPagina($event)"
              />
            </div>

            <nav class="page-nav" aria-label="Paginación de emergencias">
              <button
                type="button"
                class="page-btn"
                [disabled]="paginaSegura() <= 1"
                aria-label="Página anterior"
                (click)="irAPagina(paginaSegura() - 1)"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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
                aria-label="Página siguiente"
                (click)="irAPagina(paginaSegura() + 1)"
              >
                <span>Siguiente</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M9 6L15 12L9 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
            </nav>
          </div>
        }
      </div>
    } @else {
      <div
        [attr.aria-busy]="ocupada() ? 'true' : null"
        [attr.aria-label]="cargandoInicial() ? 'Cargando emergencias' : null"
      >
        @if (cargandoInicial()) {
          <div class="emerg-cards-grid" aria-hidden="true">
            @for (c of skeletonCards; track c) {
              <div class="emerg-grid-card">
                <div class="grid-card-head">
                  <span class="skeleton" style="width: 140px; height: 16px;"></span>
                  <span class="skeleton" style="width: 90px; height: 16px;"></span>
                </div>
                <div class="skel-row-inline">
                  <span class="skeleton" style="width: 48px; height: 24px;"></span>
                  <span class="skeleton" style="width: 150px; height: 16px;"></span>
                </div>
                <div class="skel-stack">
                  <span class="skeleton" style="width: 72%; height: 16px;"></span>
                  <span class="skeleton" style="width: 55%; height: 13px;"></span>
                </div>
                <div class="grid-card-foot">
                  <span class="skeleton" style="width: 110px; height: 14px;"></span>
                  <span class="skeleton" style="width: 16px; height: 16px;"></span>
                </div>
              </div>
            }
          </div>
        } @else if (apiError(); as err) {
          <div class="cards-empty-card">
            <p class="field-error" role="alert">{{ formatErrorText(err) }}</p>
            <button type="button" class="btn-retry" (click)="cargarSolicitudes()">
              Reintentar
            </button>
          </div>
        } @else if (solicitudesPaginadas().length === 0) {
          <div class="cards-empty-card">
            <p class="table-empty-text">{{ textoEstadoVacio() }}</p>
          </div>
        } @else {
          <div class="emerg-cards-grid tabular" [class.tbody-refreshing]="actualizando()">
            @for (sol of solicitudesPaginadas(); track sol.solicitudId) {
              <article
                class="emerg-grid-card"
                tabindex="0"
                (click)="verDetalle(sol.solicitudId)"
                (keydown.enter)="verDetalle(sol.solicitudId)"
              >
                <div class="grid-card-head">
                  <span class="code-link-text">{{ sol.solicitudId }}</span>
                  <app-status-indicator
                    [tone]="toneForEstado(sol.estadoSolicitud)"
                    [label]="formatEstado(sol.estadoSolicitud)"
                  />
                </div>

                <div class="grid-card-blood">
                  <span class="grid-blood-val">{{ sol.tipoSangreReq || 'O' }}{{ sol.factorRhReq || '+' }}</span>
                  <span class="grid-blood-units">
                    · {{ sol.cantidadReq ?? 1 }} {{ (sol.cantidadReq ?? 1) === 1 ? 'unidad' : 'unidades' }}
                  </span>
                  <span class="priority-label" [class.priority-vital]="sol.urgencia === 'ALTA_VITAL'">
                    · {{ formatUrgenciaLabel(sol.urgencia) }}
                  </span>
                </div>

                <div class="grid-card-hosp">
                  <span class="cell-primary">{{ formatHospitalLabel(sol.hospitalOrigenId) }}</span>
                  <span class="cell-sub">{{ formatAsignacion(sol) }}</span>
                </div>

                <div class="grid-card-foot">
                  <span class="date-cell">{{ formatFecha(sol.fechaHora) }}</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M9 6L15 12L9 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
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
                ariaLabel="Solicitudes por página"
                placement="top"
                [compact]="true"
                (valueChange)="cambiarFilasPorPagina($event)"
              />
            </div>

            <nav class="page-nav" aria-label="Paginación de emergencias">
              <button
                type="button"
                class="page-btn"
                [disabled]="paginaSegura() <= 1"
                aria-label="Página anterior"
                (click)="irAPagina(paginaSegura() - 1)"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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
                aria-label="Página siguiente"
                (click)="irAPagina(paginaSegura() + 1)"
              >
                <span>Siguiente</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M9 6L15 12L9 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
            </nav>
          </div>
        }
      </div>
    }
  `,
})
export class EmergenciasListComponent implements OnInit {
  private readonly emergenciasService = inject(EmergenciasService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly filtrosEstado = FILTROS_ESTADO;
  protected readonly pageSizeOptions = PAGE_SIZE_OPTIONS;
  protected readonly skeletonRows = SKELETON_ROWS;
  protected readonly skeletonCards = SKELETON_CARDS;

  protected readonly solicitudes = signal<EmergenciaMatchingResponseDTO[]>([]);
  private readonly primeraCargaCompletada = signal(false);
  protected readonly cargandoInicial = signal(false);
  protected readonly actualizando = signal(false);
  protected readonly ocupada = computed(() => this.cargandoInicial() || this.actualizando());
  protected readonly apiError = signal<ExtractedError | null>(null);

  protected readonly estadoFiltro = signal('');
  protected readonly busquedaCodigo = signal('');
  protected readonly vistaActual = signal<VistaModo>(this.cargarVistaInicial());
  protected readonly columnas = signal<ColumnaEmergenciaConfig[]>(this.cargarColumnasInicial());
  protected readonly ordenColumna = signal<ColumnaId | null>(null);
  protected readonly ordenDireccion = signal<'asc' | 'desc'>('asc');
  protected readonly filasPorPagina = signal<number>(10);
  protected readonly paginaActual = signal<number>(1);

  protected readonly draggedColId = signal<ColumnaId | null>(null);
  protected readonly dropTargetColId = signal<ColumnaId | null>(null);
  protected readonly resizingColId = signal<ColumnaId | null>(null);

  private activeResizeCleanup: (() => void) | null = null;

  protected readonly esMedico = computed(() => this.authService.currentRole() === 'MEDICO');

  protected readonly columnasModificadas = computed(() => {
    const actual = this.columnas();
    if (actual.length !== DEFAULT_COLUMNS.length) return true;
    return actual.some((col, idx) => {
      const def = DEFAULT_COLUMNS[idx];
      return col.id !== def.id || col.width !== def.width;
    });
  });

  protected readonly solicitudesFiltradas = computed(() => {
    const filtroEstado = this.estadoFiltro();
    const terminoCodigo = this.busquedaCodigo().trim().toLowerCase();
    let lista = this.solicitudes();

    if (filtroEstado) {
      lista = lista.filter((sol) => sol.estadoSolicitud === filtroEstado);
    }

    if (terminoCodigo) {
      lista = lista.filter((sol) => sol.solicitudId.toLowerCase().includes(terminoCodigo));
    }

    return lista;
  });

  protected readonly solicitudesOrdenadas = computed(() => {
    const lista = [...this.solicitudesFiltradas()];
    const col = this.ordenColumna();
    if (!col) return lista;

    const factor = this.ordenDireccion() === 'asc' ? 1 : -1;
    lista.sort((a, b) => this.compararSolicitudes(a, b, col) * factor);
    return lista;
  });

  protected readonly totalFiltradas = computed(() => this.solicitudesOrdenadas().length);

  protected readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.totalFiltradas() / this.filasPorPagina()))
  );

  protected readonly paginaSegura = computed(() =>
    Math.min(Math.max(1, this.paginaActual()), this.totalPaginas())
  );

  protected readonly solicitudesPaginadas = computed(() => {
    const pageSize = this.filasPorPagina();
    const start = (this.paginaSegura() - 1) * pageSize;
    return this.solicitudesOrdenadas().slice(start, start + pageSize);
  });

  protected readonly resumenConteo = computed(() => {
    const total = this.totalFiltradas();
    if (total === 0) return '0 solicitudes';
    const pageSize = this.filasPorPagina();
    const start = (this.paginaSegura() - 1) * pageSize + 1;
    const end = Math.min(total, start + pageSize - 1);
    return `${start}–${end} de ${total} ${total === 1 ? 'solicitud' : 'solicitudes'}`;
  });

  protected readonly paginasVisibles = computed<Array<number | 'ellipsis'>>(() => {
    const total = this.totalPaginas();
    const current = this.paginaSegura();
    if (total <= 5) {
      return Array.from({ length: total }, (_, idx) => idx + 1);
    }

    const pages: Array<number | 'ellipsis'> = [1];
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);

    if (start > 2) pages.push('ellipsis');
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    if (end < total - 1) pages.push('ellipsis');
    pages.push(total);
    return pages;
  });

  protected readonly formatEstado = formatEstadoSolicitud;
  protected readonly formatHospitalLabel = formatHospital;
  protected readonly formatUrgenciaLabel = formatUrgencia;
  protected readonly formatFecha = formatFechaCorta;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.activeResizeCleanup?.();
      this.activeResizeCleanup = null;
    });
  }

  ngOnInit(): void {
    this.cargarSolicitudes();
  }

  cargarSolicitudes(): void {
    const esInicial = !this.primeraCargaCompletada() || !!this.apiError();
    if (esInicial) {
      this.cargandoInicial.set(true);
    } else {
      this.actualizando.set(true);
    }
    this.apiError.set(null);

    this.emergenciasService.listarSolicitudes().subscribe({
      next: (list) => {
        this.cargandoInicial.set(false);
        this.actualizando.set(false);
        this.primeraCargaCompletada.set(true);
        this.solicitudes.set(list);
      },
      error: (err) => {
        this.cargandoInicial.set(false);
        this.actualizando.set(false);
        this.apiError.set(extractApiError(err));
      },
    });
  }

  seleccionarFiltro(estado: string): void {
    if (this.estadoFiltro() === estado) return;
    this.estadoFiltro.set(estado);
    this.paginaActual.set(1);
  }

  onBusquedaChange(valor: string): void {
    this.busquedaCodigo.set(valor ?? '');
    this.paginaActual.set(1);
  }

  limpiarBusqueda(): void {
    this.busquedaCodigo.set('');
    this.paginaActual.set(1);
  }

  cambiarVista(modo: VistaModo): void {
    this.vistaActual.set(modo);
    this.guardarStorage(STORAGE_VIEW_KEY, modo);
  }

  cambiarFilasPorPagina(valorStr: string): void {
    const n = Number.parseInt(valorStr, 10);
    if (!Number.isFinite(n) || n <= 0) return;
    this.filasPorPagina.set(n);
    this.paginaActual.set(1);
  }

  irAPagina(pagina: number): void {
    const clamped = Math.min(Math.max(1, pagina), this.totalPaginas());
    this.paginaActual.set(clamped);
  }

  alternarOrden(colId: ColumnaId): void {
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
    this.removerStorage(STORAGE_COLS_KEY);
  }

  restablecerAnchoColumna(event: MouseEvent, colId: ColumnaId): void {
    event.preventDefault();
    event.stopPropagation();
    const def = DEFAULT_COLUMNS.find((c) => c.id === colId);
    if (!def) return;

    const updated = this.columnas().map((c) =>
      c.id === colId ? { ...c, width: def.width } : c
    );
    this.columnas.set(updated);

    if (this.columnasModificadas()) {
      this.guardarColumnasStorage(updated);
    } else {
      this.removerStorage(STORAGE_COLS_KEY);
    }
  }

  dropEdge(targetColId: ColumnaId): 'before' | 'after' | null {
    const sourceId = this.draggedColId();
    const targetId = this.dropTargetColId();
    if (!sourceId || !targetId || targetId !== targetColId || sourceId === targetColId) {
      return null;
    }
    const cols = this.columnas();
    const fromIdx = cols.findIndex((c) => c.id === sourceId);
    const toIdx = cols.findIndex((c) => c.id === targetColId);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return null;
    return fromIdx > toIdx ? 'before' : 'after';
  }

  onColDragStart(event: DragEvent, colId: ColumnaId): void {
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
        const ghost = this.crearGhostDrag(col?.label ?? colId);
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

  onColDragOver(event: DragEvent, colId: ColumnaId): void {
    if (!this.draggedColId()) return;
    event.preventDefault();
    if (this.dropTargetColId() !== colId) {
      this.dropTargetColId.set(colId);
    }
  }

  onColDragLeave(colId: ColumnaId): void {
    if (this.dropTargetColId() === colId) {
      this.dropTargetColId.set(null);
    }
  }

  onColDrop(event: DragEvent, targetColId: ColumnaId): void {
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
    this.guardarColumnasStorage(current);
  }

  onColDragEnd(): void {
    this.draggedColId.set(null);
    this.dropTargetColId.set(null);
  }

  onResizeStart(event: PointerEvent, col: ColumnaEmergenciaConfig): void {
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
      const clamped = Math.min(MAX_COL_WIDTH, Math.max(col.minWidth, Math.round(startWidth + delta)));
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
      this.guardarColumnasStorage(this.columnas());
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    }
    this.activeResizeCleanup = cleanup;
  }

  verDetalle(solicitudId: string): void {
    void this.router.navigate(['/emergencias', solicitudId]);
  }

  textoEstadoVacio(): string {
    if (this.busquedaCodigo().trim()) {
      return 'No se encontraron solicitudes con ese código.';
    }
    if (this.estadoFiltro()) {
      return 'No hay solicitudes en este estado.';
    }
    return 'Aún no hay solicitudes registradas.';
  }

  formatAsignacion(sol: EmergenciaMatchingResponseDTO): string {
    if (sol.bancoAsignado) {
      const nombreCorto = formatHospital(sol.bancoAsignado.bancoId);
      return nombreCorto !== sol.bancoAsignado.bancoId ? nombreCorto : sol.bancoAsignado.nombre;
    }
    if (sol.estadoSolicitud === 'En Espera de Donantes' || sol.origenAsignacion === 'NINGUNO') {
      return 'Buscando en red';
    }
    return formatOrigenAsignacion(sol.origenAsignacion);
  }

  formatErrorText(err: ExtractedError): string {
    const raw = (err.mensaje || err.detalle || '').trim();
    if (!raw) return 'No pudimos cargar las emergencias. Intenta nuevamente.';
    const cap = raw.charAt(0).toUpperCase() + raw.slice(1);
    return /[.!?]$/.test(cap) ? cap : `${cap}.`;
  }

  toneForEstado(estado: EstadoSolicitud): IndicatorTone {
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

  private compararSolicitudes(
    a: EmergenciaMatchingResponseDTO,
    b: EmergenciaMatchingResponseDTO,
    col: ColumnaId
  ): number {
    switch (col) {
      case 'codigo':
        return a.solicitudId.localeCompare(b.solicitudId);
      case 'grupo': {
        const gA = `${a.tipoSangreReq ?? ''}${a.factorRhReq ?? ''}`;
        const gB = `${b.tipoSangreReq ?? ''}${b.factorRhReq ?? ''}`;
        const cmp = gA.localeCompare(gB);
        return cmp !== 0 ? cmp : (a.cantidadReq ?? 0) - (b.cantidadReq ?? 0);
      }
      case 'origen':
        return formatHospital(a.hospitalOrigenId).localeCompare(formatHospital(b.hospitalOrigenId));
      case 'prioridad': {
        const pA = a.urgencia === 'ALTA_VITAL' ? 1 : 2;
        const pB = b.urgencia === 'ALTA_VITAL' ? 1 : 2;
        return pA - pB;
      }
      case 'estado':
        return formatEstadoSolicitud(a.estadoSolicitud).localeCompare(
          formatEstadoSolicitud(b.estadoSolicitud)
        );
      case 'fecha': {
        const tA = new Date(a.fechaHora || 0).getTime() || 0;
        const tB = new Date(b.fechaHora || 0).getTime() || 0;
        return tA - tB;
      }
    }
  }

  private cargarVistaInicial(): VistaModo {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_VIEW_KEY) : null;
      return saved === 'tarjetas' ? 'tarjetas' : 'tabla';
    } catch {
      return 'tabla';
    }
  }

  private cargarColumnasInicial(): ColumnaEmergenciaConfig[] {
    const fallback = DEFAULT_COLUMNS.map((c) => ({ ...c }));
    try {
      if (typeof localStorage === 'undefined') return fallback;
      const raw = localStorage.getItem(STORAGE_COLS_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Array<{ id?: ColumnaId; width?: number }>;
      if (!Array.isArray(parsed) || parsed.length !== DEFAULT_COLUMNS.length) return fallback;

      const byId = new Map(DEFAULT_COLUMNS.map((c) => [c.id, c]));
      const seen = new Set<ColumnaId>();
      const rebuilt: ColumnaEmergenciaConfig[] = [];

      for (const item of parsed) {
        if (!item?.id || seen.has(item.id)) return fallback;
        const base = byId.get(item.id);
        if (!base) return fallback;
        seen.add(item.id);
        const w =
          typeof item.width === 'number' && Number.isFinite(item.width)
            ? Math.min(MAX_COL_WIDTH, Math.max(base.minWidth, Math.round(item.width)))
            : base.width;
        rebuilt.push({ ...base, width: w });
      }
      return rebuilt;
    } catch {
      return fallback;
    }
  }

  private guardarColumnasStorage(cols: readonly ColumnaEmergenciaConfig[]): void {
    const compact = cols.map((c) => ({ id: c.id, width: c.width }));
    this.guardarStorage(STORAGE_COLS_KEY, JSON.stringify(compact));
  }

  private guardarStorage(key: string, value: string): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
    } catch {
      // noop en entornos restringidos
    }
  }

  private crearGhostDrag(label: string): HTMLElement {
    const ghost = document.createElement('div');
    ghost.className = 'col-drag-ghost';

    const svgNs = 'http://www.w3.org/2000/svg';
    const grip = document.createElementNS(svgNs, 'svg');
    grip.setAttribute('width', '10');
    grip.setAttribute('height', '14');
    grip.setAttribute('viewBox', '0 0 10 14');
    grip.setAttribute('fill', 'currentColor');
    grip.setAttribute('aria-hidden', 'true');
    for (const [cx, cy] of [
      ['2.5', '3'],
      ['7.5', '3'],
      ['2.5', '7'],
      ['7.5', '7'],
      ['2.5', '11'],
      ['7.5', '11'],
    ]) {
      const dot = document.createElementNS(svgNs, 'circle');
      dot.setAttribute('cx', cx);
      dot.setAttribute('cy', cy);
      dot.setAttribute('r', '1.2');
      grip.appendChild(dot);
    }

    const text = document.createElement('span');
    text.textContent = label;

    ghost.appendChild(grip);
    ghost.appendChild(text);
    return ghost;
  }

  private removerStorage(key: string): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(key);
      }
    } catch {
      // noop
    }
  }
}
