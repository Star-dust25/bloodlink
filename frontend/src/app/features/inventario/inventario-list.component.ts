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
import { forkJoin } from 'rxjs';
import { BANCOS_PIURA_CATALOGO, FACTORES_RH, GRUPOS_SANGUINEOS } from '../../core/config/api.config';
import {
  BancoStockResumenDTO,
  EstadoUnidad,
  StockRedResponseDTO,
  UnidadSangreResponseDTO,
} from '../../core/models/inventario.model';
import { AuthService } from '../../core/services/auth.service';
import { InventarioService } from '../../core/services/inventario.service';
import { ExtractedError, extractApiError } from '../../core/utils/error.util';
import { formatHospital } from '../../core/utils/label.util';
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
import {
  IndicatorTone,
  StatusIndicatorComponent,
} from '../../shared/ui/status-indicator/status-indicator.component';

type InventarioTab = 'STOCK_RED' | 'UNIDADES';
type VistaModo = 'tabla' | 'tarjetas';
type HospColumnaId = 'establecimiento' | 'sector' | 'zona' | 'disponibles' | 'porVencer';
type BolsaColumnaId = 'codigo' | 'grupo' | 'hospital' | 'estado' | 'vencimiento';

const STORAGE_VIEW_KEY = 'bloodlink_inv_view_v1';
const STORAGE_HOSP_COLS_KEY = 'bloodlink_inv_hosp_cols_v1';
const STORAGE_BOLSAS_COLS_KEY = 'bloodlink_inv_bolsas_cols_v1';

const DEFAULT_HOSP_COLUMNS: readonly DynamicColumnConfig<HospColumnaId>[] = [
  { id: 'establecimiento', label: 'Establecimiento', width: 280, minWidth: 180 },
  { id: 'sector', label: 'Sector', width: 135, minWidth: 100 },
  { id: 'zona', label: 'Zona', width: 170, minWidth: 120 },
  { id: 'disponibles', label: 'Disponibles', width: 150, minWidth: 120 },
  { id: 'porVencer', label: 'Por vencer (≤ 7 días)', width: 205, minWidth: 165 },
];

const DEFAULT_BOLSAS_COLUMNS: readonly DynamicColumnConfig<BolsaColumnaId>[] = [
  { id: 'codigo', label: 'Código de bolsa', width: 235, minWidth: 175 },
  { id: 'grupo', label: 'Grupo', width: 110, minWidth: 90 },
  { id: 'hospital', label: 'Hospital', width: 245, minWidth: 165 },
  { id: 'estado', label: 'Estado', width: 170, minWidth: 130 },
  { id: 'vencimiento', label: 'Vencimiento', width: 185, minWidth: 140 },
];

const HOSPITAL_PILLS: ReadonlyArray<{ id: string; label: string }> = [
  { id: '', label: 'Todos' },
  { id: 'HOSP-MINSA-01', label: 'Santa Rosa' },
  { id: 'HOSP-ESSALUD-04', label: 'Cayetano Heredia' },
  { id: 'HOSP-MINSA-02', label: 'Sullana' },
  { id: 'CLIN-PRIV-01', label: 'Miraflores' },
];

const ESTADOS_BOLSA: ReadonlyArray<{ value: string; label: string }> = [
  { value: '', label: 'Todas' },
  { value: 'Disponible', label: 'Disponibles' },
  { value: 'Reservada', label: 'Reservadas' },
  { value: 'Transfundida', label: 'Transfundidas' },
  { value: 'Caducada', label: 'Vencidas' },
];

const HOSPITAL_SELECT_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'Todos los hospitales' },
  ...BANCOS_PIURA_CATALOGO.map((b) => ({
    value: b.id,
    label: formatHospital(b.id),
  })),
];

const GRUPO_SELECT_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'Todos los grupos' },
  ...GRUPOS_SANGUINEOS.flatMap((tipo) =>
    FACTORES_RH.map((rh) => ({
      value: `${tipo}${rh}`,
      label: `Grupo ${tipo}${rh}`,
    }))
  ),
];

const PAGE_SIZE_OPTIONS: readonly SelectOption[] = [
  { value: '5', label: '5' },
  { value: '10', label: '10' },
  { value: '20', label: '20' },
  { value: '50', label: '50' },
];

const SKELETON_HOSP_ROWS = [0, 1, 2, 3];
const SKELETON_BOLSA_ROWS = [0, 1, 2, 3, 4];
const SKELETON_CARDS = [0, 1, 2, 3, 4, 5];

@Component({
  selector: 'app-inventario-list',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, StatusIndicatorComponent, CustomSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Inventario de sangre">
      @if (esPersonalBanco()) {
        <a routerLink="/inventario/nueva" class="btn btn-primary">
          Registrar unidad
        </a>
      }
    </app-page-header>

    <div class="inv-tab-row">
      <div class="view-segmented" role="tablist" aria-label="Vista de inventario">
        <button
          type="button"
          class="view-seg-btn"
          role="tab"
          [class.active]="activeTab() === 'STOCK_RED'"
          [attr.aria-selected]="activeTab() === 'STOCK_RED'"
          (click)="cambiarTab('STOCK_RED')"
        >
          Disponibilidad por hospital
        </button>
        <button
          type="button"
          class="view-seg-btn"
          role="tab"
          [class.active]="activeTab() === 'UNIDADES'"
          [attr.aria-selected]="activeTab() === 'UNIDADES'"
          (click)="cambiarTab('UNIDADES')"
        >
          <span>Bolsas registradas</span>
          @if (!cargandoInicial()) {
            <span class="inv-tab-count tabular">({{ unidades().length }})</span>
          }
        </button>
      </div>
    </div>

    <!-- FRANJA RESUMEN UNIFICADA -->
    <section class="inv-summary-strip tabular" aria-label="Resumen del inventario">
      @if (cargandoInicial()) {
        <div class="inv-summary-col">
          <span class="skeleton" style="width: 85px; height: 14px;"></span>
          <span class="skeleton" style="width: 140px; height: 28px;"></span>
        </div>
        <div class="inv-summary-col">
          <span class="skeleton" style="width: 120px; height: 14px;"></span>
          <span class="skeleton" style="width: 110px; height: 22px;"></span>
        </div>
        <div class="inv-summary-col">
          <span class="skeleton" style="width: 105px; height: 14px;"></span>
          <span class="skeleton" style="width: 155px; height: 22px;"></span>
        </div>
      } @else {
        <div class="inv-summary-col">
          <span class="inv-sum-label">Disponibles</span>
          <div class="inv-sum-val-row">
            <span class="inv-sum-num">{{ stockDisponibleTotal() }}</span>
            <span class="inv-sum-unit">{{ stockDisponibleTotal() === 1 ? 'unidad' : 'unidades' }}</span>
            @if (etiquetaGrupoResumen(); as tag) {
              <span class="inv-sum-filter-tag">· {{ tag }}</span>
            }
          </div>
        </div>

        <div class="inv-summary-col">
          <span class="inv-sum-label">Por vencer (≤ 7 días)</span>
          @if (totalPorVencer() > 0) {
            <app-status-indicator
              tone="warning"
              [label]="totalPorVencer() + (totalPorVencer() === 1 ? ' unidad' : ' unidades')"
            />
          } @else {
            <span class="inv-muted-val">Ninguna</span>
          }
        </div>

        <div class="inv-summary-col">
          <span class="inv-sum-label">Abastecimiento</span>
          <app-status-indicator
            [tone]="abastecimientoTone()"
            [label]="abastecimientoLabel()"
          />
          <span class="inv-sum-sub">{{ subtextoAbastecimiento() }}</span>
        </div>
      }
    </section>

    @if (apiError(); as err) {
      <div class="inline-error-row">
        <p class="field-error" role="alert">{{ formatErrorText(err) }}</p>
        <button type="button" class="btn-retry" (click)="recargarTodo()">Reintentar</button>
      </div>
    }

    <!-- CONTROLES DE 2 FILAS POR PESTAÑA (CERO <select>) -->
    <section class="emerg-toolbar" aria-label="Controles de inventario">
      @if (activeTab() === 'STOCK_RED') {
        <div class="emerg-toolbar-top">
          <div class="inv-scroll-pills" role="tablist" aria-label="Filtrar disponibilidad por hospital">
            @for (hosp of hospitalPills; track hosp.id) {
              <button
                type="button"
                role="tab"
                class="filter-pill"
                [class.active]="hospitalFiltroStock() === hosp.id"
                [attr.aria-selected]="hospitalFiltroStock() === hosp.id"
                (click)="seleccionarHospitalStock(hosp.id)"
              >
                {{ hosp.label }}
              </button>
            }
          </div>

          <div class="emerg-toolbar-utils">
            @if (vistaActual() === 'tabla' && hospColsModificadas()) {
              <button type="button" class="btn-reset-cols" (click)="restablecerHospColumnas()">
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
              (click)="recargarTodo()"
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
          <div class="inv-group-filters">
            <div class="pill-tablist" role="group" aria-label="Filtrar por grupo sanguíneo">
              <button
                type="button"
                class="filter-pill filter-pill-sm"
                [class.active]="tipoFiltroStock() === ''"
                (click)="seleccionarTipoStock('')"
              >
                Todos
              </button>
              @for (g of grupos; track g) {
                <button
                  type="button"
                  class="filter-pill filter-pill-sm"
                  [class.active]="tipoFiltroStock() === g"
                  (click)="seleccionarTipoStock(g)"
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
                [class.active]="rhFiltroStock() === ''"
                (click)="seleccionarRhStock('')"
              >
                Todos
              </button>
              @for (rh of factoresRh; track rh) {
                <button
                  type="button"
                  class="filter-pill filter-pill-sm"
                  [class.active]="rhFiltroStock() === rh"
                  (click)="seleccionarRhStock(rh)"
                >
                  {{ rh }}
                </button>
              }
            </div>
          </div>

          @if (!cargandoInicial()) {
            <span class="emerg-count-summary tabular">{{ hospResumenConteo() }}</span>
          }
        </div>
      } @else {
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
              placeholder="Buscar por código de bolsa..."
              aria-label="Buscar por código de bolsa"
              [value]="busquedaCodigoBolsa()"
              (input)="onBusquedaBolsaChange($any($event.target).value)"
            />
            @if (busquedaCodigoBolsa()) {
              <button
                type="button"
                class="code-search-clear"
                aria-label="Limpiar búsqueda"
                (click)="limpiarBusquedaBolsa()"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
                </svg>
              </button>
            }
          </div>

          <div class="emerg-toolbar-utils">
            @if (vistaActual() === 'tabla' && bolsasColsModificadas()) {
              <button type="button" class="btn-reset-cols" (click)="restablecerBolsasColumnas()">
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
              (click)="recargarTodo()"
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
            <div class="pill-tablist" role="tablist" aria-label="Filtrar bolsas por estado">
              @for (est of estadosBolsa; track est.value) {
                <button
                  type="button"
                  role="tab"
                  class="filter-pill filter-pill-sm"
                  [class.active]="estadoFiltroBolsas() === est.value"
                  [attr.aria-selected]="estadoFiltroBolsas() === est.value"
                  (click)="seleccionarEstadoBolsas(est.value)"
                >
                  {{ est.label }}
                </button>
              }
            </div>

            <app-custom-select
              [options]="hospitalSelectOptions"
              [value]="hospitalFiltroBolsas()"
              ariaLabel="Filtrar bolsas por hospital"
              [compact]="true"
              (valueChange)="seleccionarHospitalBolsas($event)"
            />

            <app-custom-select
              [options]="grupoSelectOptions"
              [value]="grupoFiltroBolsas()"
              ariaLabel="Filtrar bolsas por grupo sanguíneo"
              [compact]="true"
              (valueChange)="seleccionarGrupoBolsas($event)"
            />
          </div>

          @if (!cargandoInicial()) {
            <span class="emerg-count-summary tabular">{{ bolsasResumenConteo() }}</span>
          }
        </div>
      }
    </section>

    <!-- CONTENIDO PESTAÑA 1: DISPONIBILIDAD POR HOSPITAL -->
    @if (activeTab() === 'STOCK_RED') {
      @if (vistaActual() === 'tabla') {
        <div class="emerg-card">
          <div class="emerg-table-scroll">
            <table class="emerg-table tabular">
              <colgroup>
                @for (col of hospColumnas(); track col.id) {
                  <col [style.width.px]="col.width" />
                }
              </colgroup>
              <thead>
                <tr>
                  @for (col of hospColumnas(); track col.id; let isLast = $last) {
                    <th
                      [attr.draggable]="hospResizingColId() === col.id ? 'false' : 'true'"
                      [class.col-resizing-th]="hospResizingColId() === col.id"
                      [class.col-dragging]="hospDraggedColId() === col.id"
                      [class.col-drop-th]="hospDropEdge(col.id) !== null"
                      [class.col-drop-before]="hospDropEdge(col.id) === 'before'"
                      [class.col-drop-after]="hospDropEdge(col.id) === 'after'"
                      (dragstart)="onHospDragStart($event, col.id)"
                      (dragover)="onHospDragOver($event, col.id)"
                      (dragleave)="onHospDragLeave(col.id)"
                      (drop)="onHospDrop($event, col.id)"
                      (dragend)="onHospDragEnd()"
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
                          (click)="alternarHospOrden(col.id)"
                        >
                          <span>{{ col.label }}</span>
                          @if (hospOrdenColumna() === col.id) {
                            <svg
                              class="sort-chevron"
                              [class.desc]="hospOrdenDireccion() === 'desc'"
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
                          [class.resizing]="hospResizingColId() === col.id"
                          title="Arrastra para ajustar el ancho (doble clic para restablecer)"
                          aria-hidden="true"
                          (pointerdown)="onHospResizeStart($event, col)"
                          (dblclick)="restablecerHospAncho($event, col.id)"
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
                  @for (row of skeletonHospRows; track row) {
                    <tr>
                      @for (col of hospColumnas(); track col.id) {
                        <td
                          [class.col-resizing-td]="hospResizingColId() === col.id"
                          [class.col-dragging]="hospDraggedColId() === col.id"
                          [class.col-drop-before]="hospDropEdge(col.id) === 'before'"
                          [class.col-drop-after]="hospDropEdge(col.id) === 'after'"
                        >
                          @switch (col.id) {
                            @case ('establecimiento') {
                              <span class="skeleton" style="width: 72%; height: 16px;"></span>
                            }
                            @case ('sector') {
                              <span class="skeleton" style="width: 60px; height: 15px;"></span>
                            }
                            @case ('zona') {
                              <span class="skeleton" style="width: 90px; height: 15px;"></span>
                            }
                            @case ('disponibles') {
                              <span class="skeleton" style="width: 52px; height: 18px;"></span>
                            }
                            @case ('porVencer') {
                              <span class="skeleton" style="width: 88px; height: 16px;"></span>
                            }
                          }
                        </td>
                      }
                    </tr>
                  }
                } @else if (hospPaginados().length === 0) {
                  <tr class="table-state-row">
                    <td [attr.colspan]="hospColumnas().length">
                      <p class="table-empty-text">No hay hospitales con los filtros aplicados.</p>
                    </td>
                  </tr>
                } @else {
                  @for (b of hospPaginados(); track b.bancoId) {
                    <tr>
                      @for (col of hospColumnas(); track col.id) {
                        <td
                          [class.col-resizing-td]="hospResizingColId() === col.id"
                          [class.col-dragging]="hospDraggedColId() === col.id"
                          [class.col-drop-before]="hospDropEdge(col.id) === 'before'"
                          [class.col-drop-after]="hospDropEdge(col.id) === 'after'"
                        >
                          @switch (col.id) {
                            @case ('establecimiento') {
                              <span class="cell-primary cell-ellipsis" style="display: block;">
                                {{ formatHospitalLabel(b.bancoId, b.nombre) }}
                              </span>
                            }
                            @case ('sector') {
                              <span>{{ b.tipoInstitucion }}</span>
                            }
                            @case ('zona') {
                              <span>{{ b.jurisdiccion }}</span>
                            }
                            @case ('disponibles') {
                              <span class="inv-qty-val">{{ b.unidadesDisponibles }}</span>
                              <span class="inv-qty-unit"> u.</span>
                            }
                            @case ('porVencer') {
                              @if (b.proximasACaducar7Dias > 0) {
                                <app-status-indicator
                                  tone="warning"
                                  [label]="b.proximasACaducar7Dias + (b.proximasACaducar7Dias === 1 ? ' unidad' : ' unidades')"
                                />
                              } @else {
                                <span class="inv-muted-val">Ninguna</span>
                              }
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

          @if (!cargandoInicial() && hospTotalFiltrados() > 0) {
            <div class="emerg-pagination">
              <div class="page-size-control">
                <span>Mostrar</span>
                <app-custom-select
                  [options]="pageSizeOptions"
                  [value]="hospFilasPorPagina().toString()"
                  ariaLabel="Hospitales por página"
                  placement="top"
                  [compact]="true"
                  (valueChange)="cambiarHospFilasPorPagina($event)"
                />
              </div>

              <nav class="page-nav" aria-label="Paginación de hospitales">
                <button
                  type="button"
                  class="page-btn"
                  [disabled]="hospPaginaSegura() <= 1"
                  (click)="irAHospPagina(hospPaginaSegura() - 1)"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <span>Anterior</span>
                </button>

                @for (item of hospPaginasVisibles(); track $index) {
                  @if (item === 'ellipsis') {
                    <span class="page-ellipsis" aria-hidden="true">...</span>
                  } @else {
                    <button
                      type="button"
                      class="page-btn tabular"
                      [class.active]="item === hospPaginaSegura()"
                      [attr.aria-current]="item === hospPaginaSegura() ? 'page' : null"
                      (click)="irAHospPagina(item)"
                    >
                      {{ item }}
                    </button>
                  }
                }

                <button
                  type="button"
                  class="page-btn"
                  [disabled]="hospPaginaSegura() >= hospTotalPaginas()"
                  (click)="irAHospPagina(hospPaginaSegura() + 1)"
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
          <div class="inv-cards-grid">
            @for (card of skeletonHospRows; track card) {
              <div class="inv-hosp-card">
                <span class="skeleton" style="width: 70%; height: 18px;"></span>
                <span class="skeleton" style="width: 45%; height: 14px;"></span>
                <span class="skeleton" style="width: 90px; height: 32px;"></span>
              </div>
            }
          </div>
        } @else if (hospPaginados().length === 0) {
          <div class="cards-empty-card">
            <p class="table-empty-text">No hay hospitales con los filtros aplicados.</p>
          </div>
        } @else {
          <div class="inv-cards-grid tabular" [class.tbody-refreshing]="actualizando()">
            @for (b of hospPaginados(); track b.bancoId) {
              <article class="inv-hosp-card">
                <div class="grid-card-hosp">
                  <div class="cell-primary">{{ formatHospitalLabel(b.bancoId, b.nombre) }}</div>
                  <div class="cell-sub">{{ b.tipoInstitucion }} · {{ b.jurisdiccion }}</div>
                </div>

                <div class="inv-hosp-num-row">
                  <span class="inv-hosp-num">{{ b.unidadesDisponibles }}</span>
                  <span class="inv-sum-unit">
                    {{ b.unidadesDisponibles === 1 ? 'unidad disponible' : 'unidades disponibles' }}
                  </span>
                </div>

                <div class="grid-card-foot">
                  <span class="inv-sum-label">Por vencer</span>
                  @if (b.proximasACaducar7Dias > 0) {
                    <app-status-indicator
                      tone="warning"
                      [label]="b.proximasACaducar7Dias + (b.proximasACaducar7Dias === 1 ? ' unidad' : ' unidades')"
                    />
                  } @else {
                    <span class="inv-muted-val">Ninguna</span>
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
                [value]="hospFilasPorPagina().toString()"
                ariaLabel="Hospitales por página"
                placement="top"
                [compact]="true"
                (valueChange)="cambiarHospFilasPorPagina($event)"
              />
            </div>

            <nav class="page-nav" aria-label="Paginación de hospitales">
              <button
                type="button"
                class="page-btn"
                [disabled]="hospPaginaSegura() <= 1"
                (click)="irAHospPagina(hospPaginaSegura() - 1)"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <span>Anterior</span>
              </button>

              @for (item of hospPaginasVisibles(); track $index) {
                @if (item === 'ellipsis') {
                  <span class="page-ellipsis" aria-hidden="true">...</span>
                } @else {
                  <button
                    type="button"
                    class="page-btn tabular"
                    [class.active]="item === hospPaginaSegura()"
                    [attr.aria-current]="item === hospPaginaSegura() ? 'page' : null"
                    (click)="irAHospPagina(item)"
                  >
                    {{ item }}
                  </button>
                }
              }

              <button
                type="button"
                class="page-btn"
                [disabled]="hospPaginaSegura() >= hospTotalPaginas()"
                (click)="irAHospPagina(hospPaginaSegura() + 1)"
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
    }

    <!-- CONTENIDO PESTAÑA 2: BOLSAS REGISTRADAS -->
    @if (activeTab() === 'UNIDADES') {
      @if (vistaActual() === 'tabla') {
        <div class="emerg-card">
          <div class="emerg-table-scroll">
            <table class="emerg-table tabular">
              <colgroup>
                @for (col of bolsasColumnas(); track col.id) {
                  <col [style.width.px]="col.width" />
                }
              </colgroup>
              <thead>
                <tr>
                  @for (col of bolsasColumnas(); track col.id; let isLast = $last) {
                    <th
                      [attr.draggable]="bolsasResizingColId() === col.id ? 'false' : 'true'"
                      [class.col-resizing-th]="bolsasResizingColId() === col.id"
                      [class.col-dragging]="bolsasDraggedColId() === col.id"
                      [class.col-drop-th]="bolsasDropEdge(col.id) !== null"
                      [class.col-drop-before]="bolsasDropEdge(col.id) === 'before'"
                      [class.col-drop-after]="bolsasDropEdge(col.id) === 'after'"
                      (dragstart)="onBolsaDragStart($event, col.id)"
                      (dragover)="onBolsaDragOver($event, col.id)"
                      (dragleave)="onBolsaDragLeave(col.id)"
                      (drop)="onBolsaDrop($event, col.id)"
                      (dragend)="onBolsaDragEnd()"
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
                          (click)="alternarBolsasOrden(col.id)"
                        >
                          <span>{{ col.label }}</span>
                          @if (bolsasOrdenColumna() === col.id) {
                            <svg
                              class="sort-chevron"
                              [class.desc]="bolsasOrdenDireccion() === 'desc'"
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
                          [class.resizing]="bolsasResizingColId() === col.id"
                          title="Arrastra para ajustar el ancho (doble clic para restablecer)"
                          aria-hidden="true"
                          (pointerdown)="onBolsaResizeStart($event, col)"
                          (dblclick)="restablecerBolsaAncho($event, col.id)"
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
                  @for (row of skeletonBolsaRows; track row) {
                    <tr>
                      @for (col of bolsasColumnas(); track col.id) {
                        <td
                          [class.col-resizing-td]="bolsasResizingColId() === col.id"
                          [class.col-dragging]="bolsasDraggedColId() === col.id"
                          [class.col-drop-before]="bolsasDropEdge(col.id) === 'before'"
                          [class.col-drop-after]="bolsasDropEdge(col.id) === 'after'"
                        >
                          @switch (col.id) {
                            @case ('codigo') {
                              <span class="skeleton" style="width: 170px; height: 16px;"></span>
                            }
                            @case ('grupo') {
                              <span class="skeleton" style="width: 40px; height: 18px;"></span>
                            }
                            @case ('hospital') {
                              <span class="skeleton" style="width: 72%; height: 16px;"></span>
                            }
                            @case ('estado') {
                              <div class="skel-row-inline">
                                <span class="skeleton" style="width: 9px; height: 9px; flex-shrink: 0;"></span>
                                <span class="skeleton" style="width: 78px; height: 16px;"></span>
                              </div>
                            }
                            @case ('vencimiento') {
                              <span class="skeleton" style="width: 95px; height: 15px;"></span>
                            }
                          }
                        </td>
                      }
                    </tr>
                  }
                } @else if (bolsasPaginadas().length === 0) {
                  <tr class="table-state-row">
                    <td [attr.colspan]="bolsasColumnas().length">
                      <p class="table-empty-text">{{ bolsasTextoVacio() }}</p>
                    </td>
                  </tr>
                } @else {
                  @for (u of bolsasPaginadas(); track u.unidadId) {
                    <tr
                      [class.clickable-row]="puedeVerTrazabilidad()"
                      [attr.tabindex]="puedeVerTrazabilidad() ? 0 : null"
                      (click)="verHistorialBolsa(u)"
                      (keydown.enter)="verHistorialBolsa(u)"
                    >
                      @for (col of bolsasColumnas(); track col.id) {
                        <td
                          [class.col-resizing-td]="bolsasResizingColId() === col.id"
                          [class.col-dragging]="bolsasDraggedColId() === col.id"
                          [class.col-drop-before]="bolsasDropEdge(col.id) === 'before'"
                          [class.col-drop-after]="bolsasDropEdge(col.id) === 'after'"
                        >
                          @switch (col.id) {
                            @case ('codigo') {
                              <span class="code-link-text cell-ellipsis" style="display: block;">
                                {{ u.codigoBarras || u.unidadId }}
                              </span>
                            }
                            @case ('grupo') {
                              <strong class="blood-main">{{ u.tipoSangre }}{{ u.factorRh }}</strong>
                            }
                            @case ('hospital') {
                              <span class="cell-primary cell-ellipsis" style="display: block;">
                                {{ formatHospitalLabel(u.bancoId) }}
                              </span>
                            }
                            @case ('estado') {
                              <app-status-indicator
                                [tone]="toneForEstadoBolsa(u.estado)"
                                [label]="formatEstadoBolsa(u.estado)"
                              />
                            }
                            @case ('vencimiento') {
                              <span
                                class="date-cell"
                                [class.inv-exp-danger]="u.estado === 'Caducada' || u.alertaCaducidad === 'ROJO'"
                                [class.inv-exp-warning]="u.estado !== 'Caducada' && u.alertaCaducidad === 'AMARILLO'"
                              >
                                {{ formatFechaVencimiento(u.fechaCaducidad) }}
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

          @if (!cargandoInicial() && bolsasTotalFiltradas() > 0) {
            <div class="emerg-pagination">
              <div class="page-size-control">
                <span>Mostrar</span>
                <app-custom-select
                  [options]="pageSizeOptions"
                  [value]="bolsasFilasPorPagina().toString()"
                  ariaLabel="Bolsas por página"
                  placement="top"
                  [compact]="true"
                  (valueChange)="cambiarBolsasFilasPorPagina($event)"
                />
              </div>

              <nav class="page-nav" aria-label="Paginación de bolsas">
                <button
                  type="button"
                  class="page-btn"
                  [disabled]="bolsasPaginaSegura() <= 1"
                  (click)="irABolsasPagina(bolsasPaginaSegura() - 1)"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <span>Anterior</span>
                </button>

                @for (item of bolsasPaginasVisibles(); track $index) {
                  @if (item === 'ellipsis') {
                    <span class="page-ellipsis" aria-hidden="true">...</span>
                  } @else {
                    <button
                      type="button"
                      class="page-btn tabular"
                      [class.active]="item === bolsasPaginaSegura()"
                      [attr.aria-current]="item === bolsasPaginaSegura() ? 'page' : null"
                      (click)="irABolsasPagina(item)"
                    >
                      {{ item }}
                    </button>
                  }
                }

                <button
                  type="button"
                  class="page-btn"
                  [disabled]="bolsasPaginaSegura() >= bolsasTotalPaginas()"
                  (click)="irABolsasPagina(bolsasPaginaSegura() + 1)"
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
          <div class="inv-cards-grid">
            @for (card of skeletonCards; track card) {
              <div class="emerg-grid-card inv-card-static">
                <div class="grid-card-head">
                  <span class="skeleton" style="width: 155px; height: 15px;"></span>
                  <span class="skeleton" style="width: 85px; height: 15px;"></span>
                </div>
                <span class="skeleton" style="width: 56px; height: 28px;"></span>
                <span class="skeleton" style="width: 75%; height: 15px;"></span>
              </div>
            }
          </div>
        } @else if (bolsasPaginadas().length === 0) {
          <div class="cards-empty-card">
            <p class="table-empty-text">{{ bolsasTextoVacio() }}</p>
          </div>
        } @else {
          <div class="inv-cards-grid tabular" [class.tbody-refreshing]="actualizando()">
            @for (u of bolsasPaginadas(); track u.unidadId) {
              <article
                class="emerg-grid-card"
                [class.inv-card-static]="!puedeVerTrazabilidad()"
                [attr.tabindex]="puedeVerTrazabilidad() ? 0 : null"
                (click)="verHistorialBolsa(u)"
                (keydown.enter)="verHistorialBolsa(u)"
              >
                <div class="grid-card-head">
                  <span class="code-link-text">{{ u.codigoBarras || u.unidadId }}</span>
                  <app-status-indicator
                    [tone]="toneForEstadoBolsa(u.estado)"
                    [label]="formatEstadoBolsa(u.estado)"
                  />
                </div>

                <div class="grid-card-blood">
                  <span class="grid-blood-val">{{ u.tipoSangre }}{{ u.factorRh }}</span>
                </div>

                <div class="grid-card-hosp">
                  <div class="cell-primary">{{ formatHospitalLabel(u.bancoId) }}</div>
                </div>

                <div class="grid-card-foot">
                  <span
                    class="date-cell"
                    [class.inv-exp-danger]="u.estado === 'Caducada' || u.alertaCaducidad === 'ROJO'"
                    [class.inv-exp-warning]="u.estado !== 'Caducada' && u.alertaCaducidad === 'AMARILLO'"
                  >
                    Vence: {{ formatFechaVencimiento(u.fechaCaducidad) }}
                  </span>
                  @if (puedeVerTrazabilidad()) {
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M9 18L15 12L9 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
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
                [value]="bolsasFilasPorPagina().toString()"
                ariaLabel="Bolsas por página"
                placement="top"
                [compact]="true"
                (valueChange)="cambiarBolsasFilasPorPagina($event)"
              />
            </div>

            <nav class="page-nav" aria-label="Paginación de bolsas">
              <button
                type="button"
                class="page-btn"
                [disabled]="bolsasPaginaSegura() <= 1"
                (click)="irABolsasPagina(bolsasPaginaSegura() - 1)"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <span>Anterior</span>
              </button>

              @for (item of bolsasPaginasVisibles(); track $index) {
                @if (item === 'ellipsis') {
                  <span class="page-ellipsis" aria-hidden="true">...</span>
                } @else {
                  <button
                    type="button"
                    class="page-btn tabular"
                    [class.active]="item === bolsasPaginaSegura()"
                    [attr.aria-current]="item === bolsasPaginaSegura() ? 'page' : null"
                    (click)="irABolsasPagina(item)"
                  >
                    {{ item }}
                  </button>
                }
              }

              <button
                type="button"
                class="page-btn"
                [disabled]="bolsasPaginaSegura() >= bolsasTotalPaginas()"
                (click)="irABolsasPagina(bolsasPaginaSegura() + 1)"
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
    }
  `,
})
export class InventarioListComponent implements OnInit {
  private readonly inventarioService = inject(InventarioService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly hospitalPills = HOSPITAL_PILLS;
  protected readonly grupos = GRUPOS_SANGUINEOS;
  protected readonly factoresRh = FACTORES_RH;
  protected readonly estadosBolsa = ESTADOS_BOLSA;
  protected readonly hospitalSelectOptions = HOSPITAL_SELECT_OPTIONS;
  protected readonly grupoSelectOptions = GRUPO_SELECT_OPTIONS;
  protected readonly pageSizeOptions = PAGE_SIZE_OPTIONS;
  protected readonly skeletonHospRows = SKELETON_HOSP_ROWS;
  protected readonly skeletonBolsaRows = SKELETON_BOLSA_ROWS;
  protected readonly skeletonCards = SKELETON_CARDS;

  protected readonly esPersonalBanco = computed(
    () => this.authService.currentRole() === 'PERSONAL_BANCO'
  );
  protected readonly puedeVerTrazabilidad = computed(() =>
    this.authService.hasRole(['PERSONAL_BANCO', 'COORDINADOR'])
  );

  protected readonly activeTab = signal<InventarioTab>('STOCK_RED');
  protected readonly vistaActual = signal<VistaModo>(this.cargarVistaInicial());

  private readonly primeraCargaCompletada = signal(false);
  protected readonly cargandoInicial = signal(false);
  protected readonly actualizando = signal(false);
  protected readonly ocupada = computed(() => this.cargandoInicial() || this.actualizando());
  protected readonly apiError = signal<ExtractedError | null>(null);

  protected readonly stockRed = signal<StockRedResponseDTO | null>(null);
  protected readonly unidades = signal<UnidadSangreResponseDTO[]>([]);

  // Filtros Pestaña 1 (Disponibilidad por hospital)
  protected readonly hospitalFiltroStock = signal('');
  protected readonly tipoFiltroStock = signal('');
  protected readonly rhFiltroStock = signal('');

  // Filtros Pestaña 2 (Bolsas registradas)
  protected readonly busquedaCodigoBolsa = signal('');
  protected readonly estadoFiltroBolsas = signal('');
  protected readonly hospitalFiltroBolsas = signal('');
  protected readonly grupoFiltroBolsas = signal('');

  // Tablas dinámicas Pestaña 1
  protected readonly hospColumnas = signal<DynamicColumnConfig<HospColumnaId>[]>(
    loadStoredColumns(STORAGE_HOSP_COLS_KEY, DEFAULT_HOSP_COLUMNS)
  );
  protected readonly hospOrdenColumna = signal<HospColumnaId | null>(null);
  protected readonly hospOrdenDireccion = signal<'asc' | 'desc'>('asc');
  protected readonly hospFilasPorPagina = signal<number>(10);
  protected readonly hospPaginaActual = signal<number>(1);
  protected readonly hospDraggedColId = signal<HospColumnaId | null>(null);
  protected readonly hospDropTargetColId = signal<HospColumnaId | null>(null);
  protected readonly hospResizingColId = signal<HospColumnaId | null>(null);

  // Tablas dinámicas Pestaña 2
  protected readonly bolsasColumnas = signal<DynamicColumnConfig<BolsaColumnaId>[]>(
    loadStoredColumns(STORAGE_BOLSAS_COLS_KEY, DEFAULT_BOLSAS_COLUMNS)
  );
  protected readonly bolsasOrdenColumna = signal<BolsaColumnaId | null>(null);
  protected readonly bolsasOrdenDireccion = signal<'asc' | 'desc'>('asc');
  protected readonly bolsasFilasPorPagina = signal<number>(10);
  protected readonly bolsasPaginaActual = signal<number>(1);
  protected readonly bolsasDraggedColId = signal<BolsaColumnaId | null>(null);
  protected readonly bolsasDropTargetColId = signal<BolsaColumnaId | null>(null);
  protected readonly bolsasResizingColId = signal<BolsaColumnaId | null>(null);

  private activeResizeCleanup: (() => void) | null = null;

  // Resumen unificado
  protected readonly stockDisponibleTotal = computed(
    () => this.stockRed()?.stockGlobalDisponible ?? 0
  );

  protected readonly totalPorVencer = computed(() =>
    (this.stockRed()?.bancos ?? []).reduce(
      (sum, b) => sum + (b.proximasACaducar7Dias ?? 0),
      0
    )
  );

  protected readonly etiquetaGrupoResumen = computed(() => {
    const tipo = this.tipoFiltroStock();
    const rh = this.rhFiltroStock();
    if (!tipo && !rh) return '';
    if (tipo && rh) return `${tipo}${rh}`;
    if (tipo) return `Grupo ${tipo}`;
    return `Rh ${rh}`;
  });

  protected readonly abastecimientoTone = computed<IndicatorTone>(() => {
    const sr = this.stockRed();
    if (!sr) return 'neutral';
    if (sr.stockGlobalDisponible === 0) return 'critical';
    return sr.nivelAbastecimiento === 'CRITICO' ? 'warning' : 'ok';
  });

  protected readonly abastecimientoLabel = computed(() => {
    const sr = this.stockRed();
    if (!sr) return 'Evaluando';
    if (sr.stockGlobalDisponible === 0) return 'Crítico';
    return sr.nivelAbastecimiento === 'CRITICO' ? 'Stock bajo' : 'Nivel saludable';
  });

  protected readonly subtextoAbastecimiento = computed(() => {
    const hospId = this.hospitalFiltroStock();
    if (hospId) return formatHospital(hospId);
    const total = this.stockRed()?.bancos.length ?? 0;
    return `${total} ${total === 1 ? 'hospital' : 'hospitales'} en red`;
  });

  // Columnas modificadas
  protected readonly hospColsModificadas = computed(() =>
    this.estanColumnasModificadas(this.hospColumnas(), DEFAULT_HOSP_COLUMNS)
  );

  protected readonly bolsasColsModificadas = computed(() =>
    this.estanColumnasModificadas(this.bolsasColumnas(), DEFAULT_BOLSAS_COLUMNS)
  );

  // Datos filtrados, ordenados y paginados - Pestaña 1
  protected readonly hospOrdenados = computed(() => {
    const lista = [...(this.stockRed()?.bancos ?? [])];
    const col = this.hospOrdenColumna();
    if (!col) return lista;
    const factor = this.hospOrdenDireccion() === 'asc' ? 1 : -1;
    lista.sort((a, b) => this.compararBancos(a, b, col) * factor);
    return lista;
  });

  protected readonly hospTotalFiltrados = computed(() => this.hospOrdenados().length);

  protected readonly hospTotalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.hospTotalFiltrados() / this.hospFilasPorPagina()))
  );

  protected readonly hospPaginaSegura = computed(() =>
    Math.min(Math.max(1, this.hospPaginaActual()), this.hospTotalPaginas())
  );

  protected readonly hospPaginados = computed(() => {
    const pageSize = this.hospFilasPorPagina();
    const start = (this.hospPaginaSegura() - 1) * pageSize;
    return this.hospOrdenados().slice(start, start + pageSize);
  });

  protected readonly hospResumenConteo = computed(() => {
    const total = this.hospTotalFiltrados();
    if (total === 0) return '0 hospitales';
    const pageSize = this.hospFilasPorPagina();
    const start = (this.hospPaginaSegura() - 1) * pageSize + 1;
    const end = Math.min(total, start + pageSize - 1);
    return `${start}–${end} de ${total} ${total === 1 ? 'hospital' : 'hospitales'}`;
  });

  protected readonly hospPaginasVisibles = computed(() =>
    buildPaginationItems(this.hospPaginaSegura(), this.hospTotalPaginas())
  );

  // Datos filtrados, ordenados y paginados - Pestaña 2
  protected readonly bolsasFiltradas = computed(() => {
    let lista = this.unidades();
    const term = this.busquedaCodigoBolsa().trim().toLowerCase();
    const est = this.estadoFiltroBolsas();
    const hosp = this.hospitalFiltroBolsas();
    const grp = this.grupoFiltroBolsas();

    if (est) {
      lista = lista.filter((u) => u.estado === est);
    }
    if (hosp) {
      lista = lista.filter((u) => u.bancoId === hosp);
    }
    if (grp) {
      lista = lista.filter((u) => `${u.tipoSangre}${u.factorRh}` === grp);
    }
    if (term) {
      lista = lista.filter(
        (u) =>
          (u.codigoBarras || '').toLowerCase().includes(term) ||
          (u.unidadId || '').toLowerCase().includes(term)
      );
    }
    return lista;
  });

  protected readonly bolsasOrdenadas = computed(() => {
    const lista = [...this.bolsasFiltradas()];
    const col = this.bolsasOrdenColumna();
    if (!col) return lista;
    const factor = this.bolsasOrdenDireccion() === 'asc' ? 1 : -1;
    lista.sort((a, b) => this.compararBolsas(a, b, col) * factor);
    return lista;
  });

  protected readonly bolsasTotalFiltradas = computed(() => this.bolsasOrdenadas().length);

  protected readonly bolsasTotalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.bolsasTotalFiltradas() / this.bolsasFilasPorPagina()))
  );

  protected readonly bolsasPaginaSegura = computed(() =>
    Math.min(Math.max(1, this.bolsasPaginaActual()), this.bolsasTotalPaginas())
  );

  protected readonly bolsasPaginadas = computed(() => {
    const pageSize = this.bolsasFilasPorPagina();
    const start = (this.bolsasPaginaSegura() - 1) * pageSize;
    return this.bolsasOrdenadas().slice(start, start + pageSize);
  });

  protected readonly bolsasResumenConteo = computed(() => {
    const total = this.bolsasTotalFiltradas();
    if (total === 0) return '0 bolsas';
    const pageSize = this.bolsasFilasPorPagina();
    const start = (this.bolsasPaginaSegura() - 1) * pageSize + 1;
    const end = Math.min(total, start + pageSize - 1);
    return `${start}–${end} de ${total} ${total === 1 ? 'bolsa' : 'bolsas'}`;
  });

  protected readonly bolsasPaginasVisibles = computed(() =>
    buildPaginationItems(this.bolsasPaginaSegura(), this.bolsasTotalPaginas())
  );

  protected readonly bolsasTextoVacio = computed(() => {
    if (this.busquedaCodigoBolsa().trim()) {
      return 'No se encontraron bolsas con ese código.';
    }
    return 'No hay bolsas con los filtros aplicados.';
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.activeResizeCleanup?.();
    });
  }

  ngOnInit(): void {
    this.recargarTodo();
  }

  cambiarTab(tab: InventarioTab): void {
    this.activeTab.set(tab);
  }

  cambiarVista(modo: VistaModo): void {
    this.vistaActual.set(modo);
    saveStorageKey(STORAGE_VIEW_KEY, modo);
  }

  recargarTodo(): void {
    this.apiError.set(null);
    if (!this.primeraCargaCompletada()) {
      this.cargandoInicial.set(true);
    } else {
      this.actualizando.set(true);
    }

    forkJoin({
      stock: this.inventarioService.consultarStockRed({
        hospitalId: this.hospitalFiltroStock() || undefined,
        tipoSangre: this.tipoFiltroStock() || undefined,
        factorRh: this.rhFiltroStock() || undefined,
      }),
      bolsas: this.inventarioService.listarUnidades(),
    }).subscribe({
      next: ({ stock, bolsas }) => {
        this.primeraCargaCompletada.set(true);
        this.cargandoInicial.set(false);
        this.actualizando.set(false);
        this.stockRed.set(stock);
        this.unidades.set(bolsas);
      },
      error: (err) => {
        this.primeraCargaCompletada.set(true);
        this.cargandoInicial.set(false);
        this.actualizando.set(false);
        this.apiError.set(extractApiError(err));
      },
    });
  }

  private consultarSoloStockRed(): void {
    this.apiError.set(null);
    if (this.primeraCargaCompletada()) {
      this.actualizando.set(true);
    }
    this.inventarioService
      .consultarStockRed({
        hospitalId: this.hospitalFiltroStock() || undefined,
        tipoSangre: this.tipoFiltroStock() || undefined,
        factorRh: this.rhFiltroStock() || undefined,
      })
      .subscribe({
        next: (stock) => {
          this.actualizando.set(false);
          this.stockRed.set(stock);
        },
        error: (err) => {
          this.actualizando.set(false);
          this.apiError.set(extractApiError(err));
        },
      });
  }

  // Filtros Tab 1
  seleccionarHospitalStock(hospId: string): void {
    this.hospitalFiltroStock.set(hospId);
    this.hospPaginaActual.set(1);
    this.consultarSoloStockRed();
  }

  seleccionarTipoStock(tipo: string): void {
    this.tipoFiltroStock.set(tipo);
    this.hospPaginaActual.set(1);
    this.consultarSoloStockRed();
  }

  seleccionarRhStock(rh: string): void {
    this.rhFiltroStock.set(rh);
    this.hospPaginaActual.set(1);
    this.consultarSoloStockRed();
  }

  // Filtros Tab 2
  onBusquedaBolsaChange(valor: string): void {
    this.busquedaCodigoBolsa.set(valor ?? '');
    this.bolsasPaginaActual.set(1);
  }

  limpiarBusquedaBolsa(): void {
    this.busquedaCodigoBolsa.set('');
    this.bolsasPaginaActual.set(1);
  }

  seleccionarEstadoBolsas(estado: string): void {
    this.estadoFiltroBolsas.set(estado);
    this.bolsasPaginaActual.set(1);
  }

  seleccionarHospitalBolsas(hospitalId: string): void {
    this.hospitalFiltroBolsas.set(hospitalId);
    this.bolsasPaginaActual.set(1);
  }

  seleccionarGrupoBolsas(grupo: string): void {
    this.grupoFiltroBolsas.set(grupo);
    this.bolsasPaginaActual.set(1);
  }

  // Paginación Tab 1
  cambiarHospFilasPorPagina(valorStr: string): void {
    const n = Number.parseInt(valorStr, 10);
    if (!Number.isFinite(n) || n <= 0) return;
    this.hospFilasPorPagina.set(n);
    this.hospPaginaActual.set(1);
  }

  irAHospPagina(pagina: number): void {
    this.hospPaginaActual.set(Math.min(Math.max(1, pagina), this.hospTotalPaginas()));
  }

  // Paginación Tab 2
  cambiarBolsasFilasPorPagina(valorStr: string): void {
    const n = Number.parseInt(valorStr, 10);
    if (!Number.isFinite(n) || n <= 0) return;
    this.bolsasFilasPorPagina.set(n);
    this.bolsasPaginaActual.set(1);
  }

  irABolsasPagina(pagina: number): void {
    this.bolsasPaginaActual.set(Math.min(Math.max(1, pagina), this.bolsasTotalPaginas()));
  }

  // Ordenamiento
  alternarHospOrden(colId: HospColumnaId): void {
    if (this.hospOrdenColumna() === colId) {
      this.hospOrdenDireccion.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.hospOrdenColumna.set(colId);
      this.hospOrdenDireccion.set('asc');
    }
    this.hospPaginaActual.set(1);
  }

  alternarBolsasOrden(colId: BolsaColumnaId): void {
    if (this.bolsasOrdenColumna() === colId) {
      this.bolsasOrdenDireccion.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.bolsasOrdenColumna.set(colId);
      this.bolsasOrdenDireccion.set('asc');
    }
    this.bolsasPaginaActual.set(1);
  }

  // Reset de columnas
  restablecerHospColumnas(): void {
    this.hospColumnas.set(DEFAULT_HOSP_COLUMNS.map((c) => ({ ...c })));
    removeStorageKey(STORAGE_HOSP_COLS_KEY);
  }

  restablecerBolsasColumnas(): void {
    this.bolsasColumnas.set(DEFAULT_BOLSAS_COLUMNS.map((c) => ({ ...c })));
    removeStorageKey(STORAGE_BOLSAS_COLS_KEY);
  }

  restablecerHospAncho(event: MouseEvent, colId: HospColumnaId): void {
    event.preventDefault();
    event.stopPropagation();
    const def = DEFAULT_HOSP_COLUMNS.find((c) => c.id === colId);
    if (!def) return;
    const updated = this.hospColumnas().map((c) => (c.id === colId ? { ...c, width: def.width } : c));
    this.hospColumnas.set(updated);
    if (this.hospColsModificadas()) {
      saveStoredColumns(STORAGE_HOSP_COLS_KEY, updated);
    } else {
      removeStorageKey(STORAGE_HOSP_COLS_KEY);
    }
  }

  restablecerBolsaAncho(event: MouseEvent, colId: BolsaColumnaId): void {
    event.preventDefault();
    event.stopPropagation();
    const def = DEFAULT_BOLSAS_COLUMNS.find((c) => c.id === colId);
    if (!def) return;
    const updated = this.bolsasColumnas().map((c) => (c.id === colId ? { ...c, width: def.width } : c));
    this.bolsasColumnas.set(updated);
    if (this.bolsasColsModificadas()) {
      saveStoredColumns(STORAGE_BOLSAS_COLS_KEY, updated);
    } else {
      removeStorageKey(STORAGE_BOLSAS_COLS_KEY);
    }
  }

  // Drag & Drop Tab 1
  hospDropEdge(targetId: HospColumnaId): 'before' | 'after' | null {
    return computeDropEdge(
      this.hospColumnas(),
      this.hospDraggedColId(),
      this.hospDropTargetColId(),
      targetId
    );
  }

  onHospDragStart(event: DragEvent, colId: HospColumnaId): void {
    if (this.hospResizingColId()) {
      event.preventDefault();
      return;
    }
    this.hospDraggedColId.set(colId);
    this.aplicarGhostDrag(event, this.hospColumnas().find((c) => c.id === colId)?.label ?? colId, colId);
  }

  onHospDragOver(event: DragEvent, colId: HospColumnaId): void {
    if (!this.hospDraggedColId()) return;
    event.preventDefault();
    if (this.hospDropTargetColId() !== colId) {
      this.hospDropTargetColId.set(colId);
    }
  }

  onHospDragLeave(colId: HospColumnaId): void {
    if (this.hospDropTargetColId() === colId) {
      this.hospDropTargetColId.set(null);
    }
  }

  onHospDrop(event: DragEvent, targetColId: HospColumnaId): void {
    event.preventDefault();
    const sourceId = this.hospDraggedColId();
    this.hospDraggedColId.set(null);
    this.hospDropTargetColId.set(null);
    if (!sourceId || sourceId === targetColId) return;

    const current = [...this.hospColumnas()];
    const fromIdx = current.findIndex((c) => c.id === sourceId);
    const toIdx = current.findIndex((c) => c.id === targetColId);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = current.splice(fromIdx, 1);
    current.splice(toIdx, 0, moved);
    this.hospColumnas.set(current);
    saveStoredColumns(STORAGE_HOSP_COLS_KEY, current);
  }

  onHospDragEnd(): void {
    this.hospDraggedColId.set(null);
    this.hospDropTargetColId.set(null);
  }

  // Drag & Drop Tab 2
  bolsasDropEdge(targetId: BolsaColumnaId): 'before' | 'after' | null {
    return computeDropEdge(
      this.bolsasColumnas(),
      this.bolsasDraggedColId(),
      this.bolsasDropTargetColId(),
      targetId
    );
  }

  onBolsaDragStart(event: DragEvent, colId: BolsaColumnaId): void {
    if (this.bolsasResizingColId()) {
      event.preventDefault();
      return;
    }
    this.bolsasDraggedColId.set(colId);
    this.aplicarGhostDrag(event, this.bolsasColumnas().find((c) => c.id === colId)?.label ?? colId, colId);
  }

  onBolsaDragOver(event: DragEvent, colId: BolsaColumnaId): void {
    if (!this.bolsasDraggedColId()) return;
    event.preventDefault();
    if (this.bolsasDropTargetColId() !== colId) {
      this.bolsasDropTargetColId.set(colId);
    }
  }

  onBolsaDragLeave(colId: BolsaColumnaId): void {
    if (this.bolsasDropTargetColId() === colId) {
      this.bolsasDropTargetColId.set(null);
    }
  }

  onBolsaDrop(event: DragEvent, targetColId: BolsaColumnaId): void {
    event.preventDefault();
    const sourceId = this.bolsasDraggedColId();
    this.bolsasDraggedColId.set(null);
    this.bolsasDropTargetColId.set(null);
    if (!sourceId || sourceId === targetColId) return;

    const current = [...this.bolsasColumnas()];
    const fromIdx = current.findIndex((c) => c.id === sourceId);
    const toIdx = current.findIndex((c) => c.id === targetColId);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = current.splice(fromIdx, 1);
    current.splice(toIdx, 0, moved);
    this.bolsasColumnas.set(current);
    saveStoredColumns(STORAGE_BOLSAS_COLS_KEY, current);
  }

  onBolsaDragEnd(): void {
    this.bolsasDraggedColId.set(null);
    this.bolsasDropTargetColId.set(null);
  }

  // Resize Tab 1 & Tab 2
  onHospResizeStart(event: PointerEvent, col: DynamicColumnConfig<HospColumnaId>): void {
    this.iniciarResize(
      event,
      col,
      this.hospResizingColId,
      this.hospColumnas,
      STORAGE_HOSP_COLS_KEY
    );
  }

  onBolsaResizeStart(event: PointerEvent, col: DynamicColumnConfig<BolsaColumnaId>): void {
    this.iniciarResize(
      event,
      col,
      this.bolsasResizingColId,
      this.bolsasColumnas,
      STORAGE_BOLSAS_COLS_KEY
    );
  }

  verHistorialBolsa(unidad: UnidadSangreResponseDTO): void {
    if (!this.puedeVerTrazabilidad()) return;
    void this.router.navigate(['/trazabilidad', unidad.unidadId]);
  }

  // Helpers de formato y estado
  formatHospitalLabel(hospitalId?: string | null, fallback?: string): string {
    if (hospitalId) return formatHospital(hospitalId);
    return fallback || 'Hospital de la red';
  }

  formatEstadoBolsa(estado: EstadoUnidad): string {
    return estado === 'Caducada' ? 'Vencida' : estado;
  }

  toneForEstadoBolsa(estado: EstadoUnidad): IndicatorTone {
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

  formatFechaVencimiento(iso?: string | null): string {
    if (!iso) return 'Sin fecha';
    const raw = iso.trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(raw)
      ? new Date(`${raw}T12:00:00`)
      : new Date(raw);
    if (Number.isNaN(date.getTime())) return raw;

    return new Intl.DateTimeFormat('es-PE', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
      .format(date)
      .replace(/\./g, '')
      .trim();
  }

  formatErrorText(err: ExtractedError): string {
    return err.detalle ? `${err.mensaje}. ${err.detalle}` : err.mensaje;
  }

  private aplicarGhostDrag(event: DragEvent, label: string, colId: string): void {
    if (!event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', colId);
    if (typeof document !== 'undefined' && typeof event.dataTransfer.setDragImage === 'function') {
      const ghost = createColumnDragGhost(label);
      document.body.appendChild(ghost);
      event.dataTransfer.setDragImage(ghost, 24, 18);
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => ghost.remove());
      } else {
        ghost.remove();
      }
    }
  }

  private iniciarResize<T extends string>(
    event: PointerEvent,
    col: DynamicColumnConfig<T>,
    resizingSig: ReturnType<typeof signal<T | null>>,
    colsSig: ReturnType<typeof signal<DynamicColumnConfig<T>[]>>,
    storageKey: string
  ): void {
    event.preventDefault();
    event.stopPropagation();

    this.activeResizeCleanup?.();

    const startX = event.clientX;
    const startWidth = col.width;
    resizingSig.set(col.id);

    if (typeof document !== 'undefined') {
      document.body.classList.add('col-resizing-active');
    }

    const onPointerMove = (moveEvt: PointerEvent) => {
      const delta = moveEvt.clientX - startX;
      const clamped = Math.min(
        MAX_DYNAMIC_COL_WIDTH,
        Math.max(col.minWidth, Math.round(startWidth + delta))
      );
      colsSig.update((cols) =>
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
      resizingSig.set(null);
      this.activeResizeCleanup = null;
    };

    const onPointerUp = () => {
      cleanup();
      saveStoredColumns(storageKey, colsSig());
    };

    this.activeResizeCleanup = cleanup;

    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    }
  }

  private estanColumnasModificadas<T extends string>(
    actual: readonly DynamicColumnConfig<T>[],
    defaults: readonly DynamicColumnConfig<T>[]
  ): boolean {
    if (actual.length !== defaults.length) return true;
    return actual.some((col, idx) => {
      const def = defaults[idx];
      return col.id !== def.id || col.width !== def.width;
    });
  }

  private compararBancos(a: BancoStockResumenDTO, b: BancoStockResumenDTO, col: HospColumnaId): number {
    switch (col) {
      case 'establecimiento':
        return this.formatHospitalLabel(a.bancoId, a.nombre).localeCompare(
          this.formatHospitalLabel(b.bancoId, b.nombre)
        );
      case 'sector':
        return (a.tipoInstitucion || '').localeCompare(b.tipoInstitucion || '');
      case 'zona':
        return (a.jurisdiccion || '').localeCompare(b.jurisdiccion || '');
      case 'disponibles':
        return a.unidadesDisponibles - b.unidadesDisponibles;
      case 'porVencer':
        return a.proximasACaducar7Dias - b.proximasACaducar7Dias;
    }
  }

  private compararBolsas(a: UnidadSangreResponseDTO, b: UnidadSangreResponseDTO, col: BolsaColumnaId): number {
    switch (col) {
      case 'codigo':
        return (a.codigoBarras || a.unidadId).localeCompare(b.codigoBarras || b.unidadId);
      case 'grupo':
        return `${a.tipoSangre}${a.factorRh}`.localeCompare(`${b.tipoSangre}${b.factorRh}`);
      case 'hospital':
        return formatHospital(a.bancoId).localeCompare(formatHospital(b.bancoId));
      case 'estado':
        return this.formatEstadoBolsa(a.estado).localeCompare(this.formatEstadoBolsa(b.estado));
      case 'vencimiento':
        return (a.fechaCaducidad || '').localeCompare(b.fechaCaducidad || '');
    }
  }

  private cargarVistaInicial(): VistaModo {
    return readStorageKey(STORAGE_VIEW_KEY) === 'tarjetas' ? 'tarjetas' : 'tabla';
  }
}
