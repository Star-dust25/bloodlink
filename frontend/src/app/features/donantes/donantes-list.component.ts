import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { BANCOS_PIURA_CATALOGO, FACTORES_RH, GRUPOS_SANGUINEOS } from '../../core/config/api.config';
import { DonanteResponseDTO } from '../../core/models/donante.model';
import { DonantesService } from '../../core/services/donantes.service';
import { ExtractedError, extractApiError } from '../../core/utils/error.util';
import {
  formatDniProtegido,
  formatHospital,
  formatNombrePersona,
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
import { ConfirmModalComponent } from '../../shared/ui/confirm-modal/confirm-modal.component';
import {
  CustomSelectComponent,
  SelectOption,
} from '../../shared/ui/custom-select/custom-select.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { StatusIndicatorComponent } from '../../shared/ui/status-indicator/status-indicator.component';
import { SuccessModalComponent } from '../../shared/ui/success-modal/success-modal.component';

type VistaModo = 'tabla' | 'tarjetas';
type DonanteColumnaId = 'codigo' | 'donante' | 'grupo' | 'contacto' | 'hospital' | 'estado';

const STORAGE_VIEW_KEY = 'bloodlink_donantes_view';
const STORAGE_COLS_KEY = 'bloodlink_donantes_cols_v3';

const DEFAULT_COLUMNS: readonly DynamicColumnConfig<DonanteColumnaId>[] = [
  { id: 'codigo', label: 'Código', width: 178, minWidth: 155 },
  { id: 'donante', label: 'Donante', width: 250, minWidth: 185 },
  { id: 'grupo', label: 'Grupo', width: 78, minWidth: 70 },
  { id: 'contacto', label: 'Contacto', width: 200, minWidth: 155 },
  { id: 'hospital', label: 'Hospital preferido', width: 165, minWidth: 140 },
  { id: 'estado', label: 'Disponibilidad', width: 120, minWidth: 110 },
];

const HOSPITAL_SELECT_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'Todos los hospitales' },
  ...BANCOS_PIURA_CATALOGO.map((b) => ({
    value: b.id,
    label: formatHospital(b.id),
  })),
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
  selector: 'app-donantes-list',
  standalone: true,
  imports: [
    PageHeaderComponent,
    StatusIndicatorComponent,
    CustomSelectComponent,
    ConfirmModalComponent,
    SuccessModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'cerrarMenu()',
    '(document:keydown.escape)': 'onEscape($event)',
    '(window:resize)': 'cerrarMenu()',
    '(window:scroll)': 'cerrarMenu()',
  },
  template: `
    <app-page-header title="Donantes voluntarios" />

    @if (apiError(); as err) {
      <div class="inline-error-row">
        <p class="field-error" role="alert">{{ formatErrorText(err) }}</p>
        <button type="button" class="btn-retry" (click)="cargarDonantes()">Reintentar</button>
      </div>
    }

    <section class="emerg-toolbar" aria-label="Controles de búsqueda y filtros">
      <div class="emerg-toolbar-top">
        <div class="code-search-wrap" style="max-width: 360px;">
          <span class="code-search-icon" aria-hidden="true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
              <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2.1" />
              <path d="M20 20L16.2 16.2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" />
            </svg>
          </span>
          <input
            type="search"
            class="code-search-input"
            placeholder="Buscar por código, nombre o correo..."
            aria-label="Buscar donante"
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
            (click)="cargarDonantes()"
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
          <div class="pill-tablist" role="group" aria-label="Filtrar por grupo sanguíneo">
            <button
              type="button"
              class="filter-pill filter-pill-sm"
              [class.active]="tipoFiltro() === ''"
              (click)="seleccionarTipo('')"
            >
              Todos
            </button>
            @for (g of grupos; track g) {
              <button
                type="button"
                class="filter-pill filter-pill-sm"
                [class.active]="tipoFiltro() === g"
                (click)="seleccionarTipo(g)"
              >
                {{ g }}
              </button>
            }
          </div>

          <span class="inv-filter-divider" aria-hidden="true"></span>

          <div class="pill-tablist" role="group" aria-label="Filtrar por factor Rh">
            <button
              type="button"
              class="filter-pill filter-pill-sm"
              [class.active]="rhFiltro() === ''"
              (click)="seleccionarRh('')"
            >
              Todos
            </button>
            @for (rh of factoresRh; track rh) {
              <button
                type="button"
                class="filter-pill filter-pill-sm"
                [class.active]="rhFiltro() === rh"
                (click)="seleccionarRh(rh)"
              >
                {{ rh }}
              </button>
            }
          </div>

          <span class="inv-filter-divider" aria-hidden="true"></span>

          <app-custom-select
            [options]="hospitalSelectOptions"
            [value]="hospitalFiltro()"
            ariaLabel="Filtrar por hospital preferido"
            [compact]="true"
            (valueChange)="seleccionarHospital($event)"
          />
        </div>

        @if (!cargandoInicial()) {
          <span class="emerg-count-summary tabular">{{ resumenConteo() }}</span>
        }
      </div>
    </section>

    @if (vistaActual() === 'tabla') {
      <div class="emerg-card">
        <div class="emerg-table-scroll" (scroll)="cerrarMenu()">
          <table class="emerg-table tabular">
            <colgroup>
              @for (col of columnas(); track col.id) {
                <col [style.width.px]="col.width" />
              }
              <col style="width: 56px" />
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
                <th class="don-action-th"><span class="sr-only">Opciones</span></th>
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
                            <span class="skeleton" style="width: 125px; height: 16px;"></span>
                          }
                          @case ('donante') {
                            <div class="skel-stack">
                              <span class="skeleton" style="width: 78%; height: 16px;"></span>
                              <span class="skeleton" style="width: 50%; height: 13px;"></span>
                            </div>
                          }
                          @case ('grupo') {
                            <span class="skeleton" style="width: 36px; height: 18px;"></span>
                          }
                          @case ('contacto') {
                            <div class="skel-stack">
                              <span class="skeleton" style="width: 105px; height: 15px;"></span>
                              <span class="skeleton" style="width: 75%; height: 13px;"></span>
                            </div>
                          }
                          @case ('hospital') {
                            <span class="skeleton" style="width: 72%; height: 16px;"></span>
                          }
                          @case ('estado') {
                            <div class="skel-row-inline">
                              <span class="skeleton" style="width: 10px; height: 10px; flex-shrink: 0;"></span>
                              <span class="skeleton" style="width: 75px; height: 16px;"></span>
                            </div>
                          }
                        }
                      </td>
                    }
                    <td class="don-action-td">
                      <span class="skeleton" style="width: 32px; height: 32px; margin-left: auto;"></span>
                    </td>
                  </tr>
                }
              } @else if (donantesPaginados().length === 0) {
                <tr class="table-state-row">
                  <td [attr.colspan]="columnas().length + 1">
                    <p class="table-empty-text">{{ textoEstadoVacio() }}</p>
                  </td>
                </tr>
              } @else {
                @for (d of donantesPaginados(); track d.donanteId) {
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
                            <span class="code-link-text cell-ellipsis" style="display: block;">
                              {{ d.donanteId }}
                            </span>
                          }
                          @case ('donante') {
                            <div class="cell-primary cell-ellipsis">{{ formatNombre(d.nombreCompleto) }}</div>
                            <div class="cell-sub">{{ formatDni(d.dni) }}</div>
                          }
                          @case ('grupo') {
                            <strong class="blood-main">{{ d.tipoSangre }}{{ d.factorRh }}</strong>
                          }
                          @case ('contacto') {
                            <div class="cell-primary tabular">{{ d.celular || 'Sin teléfono' }}</div>
                            @if (d.correo) {
                              <div class="cell-sub cell-ellipsis">{{ d.correo }}</div>
                            }
                          }
                          @case ('hospital') {
                            <span class="cell-primary cell-ellipsis" style="display: block;">
                              {{ formatHospitalLabel(d.bancoPreferidoId) }}
                            </span>
                          }
                          @case ('estado') {
                            <app-status-indicator
                              [tone]="d.habilitadoConvocatorias ? 'ok' : 'neutral'"
                              [label]="d.habilitadoConvocatorias ? 'Disponible' : 'No disponible'"
                            />
                          }
                        }
                      </td>
                    }
                    <td class="don-action-td">
                      @if (d.habilitadoConvocatorias) {
                        <button
                          type="button"
                          class="row-menu-trigger"
                          [class.active]="menuDonante()?.donanteId === d.donanteId"
                          aria-label="Opciones del donante"
                          aria-haspopup="menu"
                          [attr.aria-expanded]="menuDonante()?.donanteId === d.donanteId"
                          (click)="toggleMenuDonante(d, $event)"
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <circle cx="12" cy="5.5" r="1.75" fill="currentColor" />
                            <circle cx="12" cy="12" r="1.75" fill="currentColor" />
                            <circle cx="12" cy="18.5" r="1.75" fill="currentColor" />
                          </svg>
                        </button>
                      }
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>

        @if (!cargandoInicial() && totalFiltrados() > 0) {
          <div class="emerg-pagination">
            <div class="page-size-control">
              <span>Mostrar</span>
              <app-custom-select
                [options]="pageSizeOptions"
                [value]="filasPorPagina().toString()"
                ariaLabel="Donantes por página"
                placement="top"
                [compact]="true"
                (valueChange)="cambiarFilasPorPagina($event)"
              />
            </div>

            <nav class="page-nav" aria-label="Paginación de donantes">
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
        <div class="donante-cards-grid">
          @for (card of skeletonCards; track card) {
            <div class="donante-grid-card">
              <div class="grid-card-head">
                <span class="skeleton" style="width: 120px; height: 15px;"></span>
                <span class="skeleton" style="width: 82px; height: 15px;"></span>
              </div>
              <div class="donante-card-identity">
                <span class="skeleton" style="width: 48px; height: 48px; border-radius: 16px;"></span>
                <div class="skel-stack" style="flex: 1;">
                  <span class="skeleton" style="width: 80%; height: 16px;"></span>
                  <span class="skeleton" style="width: 45%; height: 13px;"></span>
                </div>
              </div>
              <span class="skeleton" style="width: 70%; height: 14px;"></span>
            </div>
          }
        </div>
      } @else if (donantesPaginados().length === 0) {
        <div class="cards-empty-card">
          <p class="table-empty-text">{{ textoEstadoVacio() }}</p>
        </div>
      } @else {
        <div class="donante-cards-grid tabular" [class.tbody-refreshing]="actualizando()">
          @for (d of donantesPaginados(); track d.donanteId) {
            <article class="donante-grid-card">
              <div class="grid-card-head">
                <span class="code-link-text">{{ d.donanteId }}</span>
                <div class="donante-card-head-right">
                  <app-status-indicator
                    [tone]="d.habilitadoConvocatorias ? 'ok' : 'neutral'"
                    [label]="d.habilitadoConvocatorias ? 'Disponible' : 'No disponible'"
                  />
                  @if (d.habilitadoConvocatorias) {
                    <button
                      type="button"
                      class="row-menu-trigger"
                      [class.active]="menuDonante()?.donanteId === d.donanteId"
                      aria-label="Opciones del donante"
                      aria-haspopup="menu"
                      [attr.aria-expanded]="menuDonante()?.donanteId === d.donanteId"
                      (click)="toggleMenuDonante(d, $event)"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <circle cx="12" cy="5.5" r="1.75" fill="currentColor" />
                        <circle cx="12" cy="12" r="1.75" fill="currentColor" />
                        <circle cx="12" cy="18.5" r="1.75" fill="currentColor" />
                      </svg>
                    </button>
                  }
                </div>
              </div>

              <div class="donante-card-identity">
                <span class="donante-card-blood">{{ d.tipoSangre }}{{ d.factorRh }}</span>
                <div style="min-width: 0;">
                  <div class="cell-primary cell-ellipsis">{{ formatNombre(d.nombreCompleto) }}</div>
                  <div class="cell-sub">{{ formatDni(d.dni) }}</div>
                </div>
              </div>

              <div class="donante-card-meta">
                <span class="cell-primary">{{ formatHospitalLabel(d.bancoPreferidoId) }}</span>
                <span>{{ d.celular || 'Sin teléfono' }}</span>
                @if (d.correo) {
                  <span class="cell-sub cell-ellipsis" style="margin-top: 0;">{{ d.correo }}</span>
                }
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
              ariaLabel="Donantes por página"
              placement="top"
              [compact]="true"
              (valueChange)="cambiarFilasPorPagina($event)"
            />
          </div>

          <nav class="page-nav" aria-label="Paginación de donantes">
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

    @if (menuDonante() && menuCoords(); as coords) {
      <div
        class="row-context-menu"
        [class.open-up]="coords.openUp"
        [style.top.px]="coords.top"
        [style.right.px]="coords.right"
        role="menu"
        aria-label="Opciones del donante"
        (click)="$event.stopPropagation()"
      >
        <button
          type="button"
          role="menuitem"
          class="row-context-item item-danger"
          (click)="elegirDarDeBaja()"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M16 21V19A4 4 0 0 0 12 15H5A4 4 0 0 0 1 19V21" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            <circle cx="8.5" cy="7" r="4" stroke="currentColor" stroke-width="2" />
            <path d="M17 11H23" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
          </svg>
          <span>Dar de baja</span>
        </button>
      </div>
    }

    <app-confirm-modal
      [open]="!!donantePorDarDeBaja()"
      title="¿Dar de baja a este donante?"
      [message]="mensajeConfirmacionBaja()"
      cancelLabel="Volver"
      [confirmLabel]="procesandoBaja() ? 'Procesando...' : 'Sí, dar de baja'"
      confirmTone="danger"
      [busy]="procesandoBaja()"
      (cancel)="cancelarBaja()"
      (confirm)="confirmarBaja()"
    />

    <app-success-modal
      [open]="modalExitoAbierto()"
      title="Donante dado de baja"
      [message]="modalExitoMensaje()"
      tone="neutral"
      (closed)="cerrarModalExito()"
    />
  `,
})
export class DonantesListComponent implements OnInit {
  private readonly donantesService = inject(DonantesService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly grupos = GRUPOS_SANGUINEOS;
  protected readonly factoresRh = FACTORES_RH;
  protected readonly hospitalSelectOptions = HOSPITAL_SELECT_OPTIONS;
  protected readonly pageSizeOptions = PAGE_SIZE_OPTIONS;
  protected readonly skeletonRows = SKELETON_ROWS;
  protected readonly skeletonCards = SKELETON_CARDS;

  protected readonly donantes = signal<DonanteResponseDTO[]>([]);
  private readonly primeraCargaCompletada = signal(false);
  protected readonly cargandoInicial = signal(false);
  protected readonly actualizando = signal(false);
  protected readonly ocupada = computed(() => this.cargandoInicial() || this.actualizando());
  protected readonly apiError = signal<ExtractedError | null>(null);

  // Filtros y vista
  protected readonly vistaActual = signal<VistaModo>(this.cargarVistaInicial());
  protected readonly busqueda = signal('');
  protected readonly tipoFiltro = signal('');
  protected readonly rhFiltro = signal('');
  protected readonly hospitalFiltro = signal('');

  // Tabla dinámica
  protected readonly columnas = signal<DynamicColumnConfig<DonanteColumnaId>[]>(
    loadStoredColumns(STORAGE_COLS_KEY, DEFAULT_COLUMNS)
  );
  protected readonly ordenColumna = signal<DonanteColumnaId | null>(null);
  protected readonly ordenDireccion = signal<'asc' | 'desc'>('asc');
  protected readonly filasPorPagina = signal<number>(10);
  protected readonly paginaActual = signal<number>(1);

  protected readonly draggedColId = signal<DonanteColumnaId | null>(null);
  protected readonly dropTargetColId = signal<DonanteColumnaId | null>(null);
  protected readonly resizingColId = signal<DonanteColumnaId | null>(null);

  // Menú contextual y modales de baja
  protected readonly menuDonante = signal<DonanteResponseDTO | null>(null);
  protected readonly menuCoords = signal<{ top: number; right: number; openUp: boolean } | null>(null);
  protected readonly donantePorDarDeBaja = signal<DonanteResponseDTO | null>(null);
  protected readonly procesandoBaja = signal(false);
  protected readonly modalExitoAbierto = signal(false);
  protected readonly modalExitoMensaje = signal('');

  private activeResizeCleanup: (() => void) | null = null;

  protected readonly formatNombre = formatNombrePersona;
  protected readonly formatDni = formatDniProtegido;
  protected readonly formatHospitalLabel = formatHospital;

  protected readonly columnasModificadas = computed(() => {
    const actual = this.columnas();
    if (actual.length !== DEFAULT_COLUMNS.length) return true;
    return actual.some((col, idx) => {
      const def = DEFAULT_COLUMNS[idx];
      return col.id !== def.id || col.width !== def.width;
    });
  });

  protected readonly mensajeConfirmacionBaja = computed(() => {
    const d = this.donantePorDarDeBaja();
    if (!d) return '';
    return `${formatNombrePersona(d.nombreCompleto)} (${d.tipoSangre}${d.factorRh}) dejará de recibir convocatorias de donación.`;
  });

  protected readonly donantesFiltrados = computed(() => {
    let lista = this.donantes();
    const tipo = this.tipoFiltro();
    const rh = this.rhFiltro();
    const hosp = this.hospitalFiltro();
    const term = this.busqueda().trim().toLowerCase();

    if (tipo) {
      lista = lista.filter((d) => d.tipoSangre === tipo);
    }
    if (rh) {
      lista = lista.filter((d) => d.factorRh === rh);
    }
    if (hosp) {
      lista = lista.filter((d) => d.bancoPreferidoId === hosp);
    }
    if (term) {
      lista = lista.filter(
        (d) =>
          (d.donanteId || '').toLowerCase().includes(term) ||
          (d.nombreCompleto || '').toLowerCase().includes(term) ||
          (d.correo || '').toLowerCase().includes(term)
      );
    }
    return lista;
  });

  protected readonly donantesOrdenados = computed(() => {
    const lista = [...this.donantesFiltrados()];
    const col = this.ordenColumna();
    if (!col) return lista;
    const factor = this.ordenDireccion() === 'asc' ? 1 : -1;
    lista.sort((a, b) => this.compararDonantes(a, b, col) * factor);
    return lista;
  });

  protected readonly totalFiltrados = computed(() => this.donantesOrdenados().length);

  protected readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.totalFiltrados() / this.filasPorPagina()))
  );

  protected readonly paginaSegura = computed(() =>
    Math.min(Math.max(1, this.paginaActual()), this.totalPaginas())
  );

  protected readonly donantesPaginados = computed(() => {
    const pageSize = this.filasPorPagina();
    const start = (this.paginaSegura() - 1) * pageSize;
    return this.donantesOrdenados().slice(start, start + pageSize);
  });

  protected readonly resumenConteo = computed(() => {
    const total = this.totalFiltrados();
    if (total === 0) return '0 donantes';
    const pageSize = this.filasPorPagina();
    const start = (this.paginaSegura() - 1) * pageSize + 1;
    const end = Math.min(total, start + pageSize - 1);
    return `${start}–${end} de ${total} ${total === 1 ? 'donante' : 'donantes'}`;
  });

  protected readonly paginasVisibles = computed(() =>
    buildPaginationItems(this.paginaSegura(), this.totalPaginas())
  );

  protected readonly textoEstadoVacio = computed(() => {
    if (this.donantes().length === 0) {
      return 'Aún no hay donantes registrados.';
    }
    return 'No se encontraron donantes con los filtros aplicados.';
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.activeResizeCleanup?.();
    });
  }

  ngOnInit(): void {
    removeStorageKey('bloodlink_donantes_cols_v1');
    removeStorageKey('bloodlink_donantes_cols_v2');
    this.cargarDonantes();
  }

  cargarDonantes(): void {
    this.apiError.set(null);
    if (!this.primeraCargaCompletada()) {
      this.cargandoInicial.set(true);
    } else {
      this.actualizando.set(true);
    }

    this.donantesService.listarDonantes().subscribe({
      next: (list) => {
        this.primeraCargaCompletada.set(true);
        this.cargandoInicial.set(false);
        this.actualizando.set(false);
        this.donantes.set(list);
      },
      error: (err) => {
        this.primeraCargaCompletada.set(true);
        this.cargandoInicial.set(false);
        this.actualizando.set(false);
        this.apiError.set(extractApiError(err));
      },
    });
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

  seleccionarTipo(tipo: string): void {
    this.tipoFiltro.set(tipo);
    this.paginaActual.set(1);
  }

  seleccionarRh(rh: string): void {
    this.rhFiltro.set(rh);
    this.paginaActual.set(1);
  }

  seleccionarHospital(hospitalId: string): void {
    this.hospitalFiltro.set(hospitalId);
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

  alternarOrden(colId: DonanteColumnaId): void {
    if (this.ordenColumna() === colId) {
      this.ordenDireccion.update((d) => (d === 'asc' ? 'desc' : 'asc'));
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

  restablecerAnchoColumna(event: MouseEvent, colId: DonanteColumnaId): void {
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

  dropEdge(targetColId: DonanteColumnaId): 'before' | 'after' | null {
    return computeDropEdge(
      this.columnas(),
      this.draggedColId(),
      this.dropTargetColId(),
      targetColId
    );
  }

  onColDragStart(event: DragEvent, colId: DonanteColumnaId): void {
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

  onColDragOver(event: DragEvent, colId: DonanteColumnaId): void {
    if (!this.draggedColId()) return;
    event.preventDefault();
    if (this.dropTargetColId() !== colId) {
      this.dropTargetColId.set(colId);
    }
  }

  onColDragLeave(colId: DonanteColumnaId): void {
    if (this.dropTargetColId() === colId) {
      this.dropTargetColId.set(null);
    }
  }

  onColDrop(event: DragEvent, targetColId: DonanteColumnaId): void {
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

  onResizeStart(event: PointerEvent, col: DynamicColumnConfig<DonanteColumnaId>): void {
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

  // Menú contextual y flujo de baja en modales
  toggleMenuDonante(donante: DonanteResponseDTO, event: Event): void {
    event.stopPropagation();
    if (this.menuDonante()?.donanteId === donante.donanteId) {
      this.cerrarMenu();
      return;
    }

    const el = event.currentTarget as HTMLElement | null;
    if (!el || typeof window === 'undefined') {
      this.menuCoords.set({ top: 120, right: 24, openUp: false });
      this.menuDonante.set(donante);
      return;
    }

    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 88 && rect.top > 88;
    const top = Math.max(12, Math.min(openUp ? rect.top - 6 : rect.bottom + 6, window.innerHeight - 12));
    const right = Math.min(
      Math.max(12, window.innerWidth - rect.right),
      Math.max(12, window.innerWidth - 192)
    );

    this.menuCoords.set({ top, right, openUp });
    this.menuDonante.set(donante);
  }

  cerrarMenu(): void {
    if (this.menuDonante() || this.menuCoords()) {
      this.menuDonante.set(null);
      this.menuCoords.set(null);
    }
  }

  onEscape(event: Event): void {
    if (!this.menuDonante()) return;
    event.stopPropagation();
    this.cerrarMenu();
  }

  elegirDarDeBaja(): void {
    const donante = this.menuDonante();
    this.cerrarMenu();
    if (donante) {
      this.solicitarBaja(donante);
    }
  }

  solicitarBaja(donante: DonanteResponseDTO): void {
    this.apiError.set(null);
    this.donantePorDarDeBaja.set(donante);
  }

  cancelarBaja(): void {
    if (this.procesandoBaja()) return;
    this.donantePorDarDeBaja.set(null);
  }

  confirmarBaja(): void {
    const donante = this.donantePorDarDeBaja();
    if (!donante) return;

    this.procesandoBaja.set(true);
    this.apiError.set(null);

    this.donantesService.darDeBaja(donante.donanteId).subscribe({
      next: () => {
        this.procesandoBaja.set(false);
        this.donantePorDarDeBaja.set(null);
        this.modalExitoMensaje.set(
          `Se actualizó el registro de ${formatNombrePersona(donante.nombreCompleto)} correctamente.`
        );
        this.modalExitoAbierto.set(true);
        this.cargarDonantes();
      },
      error: (err) => {
        this.procesandoBaja.set(false);
        this.donantePorDarDeBaja.set(null);
        this.apiError.set(extractApiError(err));
      },
    });
  }

  cerrarModalExito(): void {
    this.modalExitoAbierto.set(false);
  }

  formatErrorText(err: ExtractedError): string {
    return err.detalle ? `${err.mensaje}. ${err.detalle}` : err.mensaje;
  }

  private compararDonantes(
    a: DonanteResponseDTO,
    b: DonanteResponseDTO,
    col: DonanteColumnaId
  ): number {
    switch (col) {
      case 'codigo':
        return a.donanteId.localeCompare(b.donanteId);
      case 'donante':
        return formatNombrePersona(a.nombreCompleto).localeCompare(
          formatNombrePersona(b.nombreCompleto)
        );
      case 'grupo':
        return `${a.tipoSangre}${a.factorRh}`.localeCompare(`${b.tipoSangre}${b.factorRh}`);
      case 'contacto':
        return (a.correo || a.celular || '').localeCompare(b.correo || b.celular || '');
      case 'hospital':
        return formatHospital(a.bancoPreferidoId).localeCompare(
          formatHospital(b.bancoPreferidoId)
        );
      case 'estado':
        return Number(b.habilitadoConvocatorias) - Number(a.habilitadoConvocatorias);
    }
  }

  private cargarVistaInicial(): VistaModo {
    return readStorageKey(STORAGE_VIEW_KEY) === 'tarjetas' ? 'tarjetas' : 'tabla';
  }
}
