import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import { BANCOS_PIURA_CATALOGO, BancoCatalogoItem } from '../../../core/config/api.config';

const BANCOS_GEO: readonly BancoCatalogoItem[] = BANCOS_PIURA_CATALOGO;

@Component({
  selector: 'app-red-bancos-map',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="red-map-wrap">
      <div
        #mapHost
        class="red-map-canvas bloodlink-map-host"
        role="region"
        aria-label="Mapa de la red de bancos de sangre en Piura"
      ></div>

      @if (!hospitalDestinoId()) {
        <button
          type="button"
          class="map-scope-btn"
          (click)="toggleVistaCompleta()"
        >
          {{ vistaCompleta() ? 'Enfocar seleccionado' : 'Ver toda la red' }}
        </button>
      }

      @if (modoRespaldo()) {
        <div class="map-fallback-overlay" role="status">
          <span class="map-fallback-pill">Modo respaldo activo · Búsqueda por zona y distrito</span>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      flex: 1 1 auto;
      width: 100%;
      height: 100%;
      min-height: inherit;
    }
    .red-map-wrap {
      position: relative;
      width: 100%;
      height: 100%;
      min-height: inherit;
      background-color: #EFE9DF;
      border-radius: inherit;
      overflow: hidden;
    }
    .red-map-canvas {
      width: 100%;
      height: 100%;
      min-height: inherit;
    }
  `],
})
export class RedBancosMapComponent implements AfterViewInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly mapHost = viewChild.required<ElementRef<HTMLDivElement>>('mapHost');

  readonly hospitalOrigenId = input.required<string>();
  readonly hospitalDestinoId = input<string | null>(null);
  readonly interactive = input<boolean>(true);
  readonly modoRespaldo = input<boolean>(false);
  readonly hospitalSelected = output<string>();

  protected readonly vistaCompleta = signal(false);

  private map: L.Map | null = null;
  private layerGroup: L.LayerGroup | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private initialized = false;
  private hasFramedOnce = false;
  private lastOrigenId = '';

  constructor() {
    effect(() => {
      const origenId = this.hospitalOrigenId();
      const destinoId = this.hospitalDestinoId();
      const isInteractive = this.interactive();
      const fullView = this.vistaCompleta();

      if (origenId !== this.lastOrigenId) {
        this.lastOrigenId = origenId;
        if (fullView) {
          this.vistaCompleta.set(false);
          return;
        }
      }

      if (this.initialized) {
        this.renderRed(origenId, destinoId, isInteractive, fullView);
      }
    });

    this.destroyRef.onDestroy(() => {
      this.resizeObserver?.disconnect();
      this.resizeObserver = null;
      try {
        this.map?.remove();
      } catch {
        // Ignora errores de limpieza en entornos sin layout (jsdom)
      }
      this.map = null;
      this.layerGroup = null;
    });
  }

  ngAfterViewInit(): void {
    this.initMap();
  }

  toggleVistaCompleta(): void {
    this.vistaCompleta.update((v) => !v);
  }

  private prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private initMap(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const hostEl = this.mapHost().nativeElement;
    if (!hostEl) return;

    try {
      const map = L.map(hostEl, {
        zoomControl: true,
        attributionControl: true,
        scrollWheelZoom: false,
      });

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap',
      }).addTo(map);

      const group = L.layerGroup().addTo(map);
      this.map = map;
      this.layerGroup = group;
      this.initialized = true;
      this.lastOrigenId = this.hospitalOrigenId();

      this.renderRed(
        this.hospitalOrigenId(),
        this.hospitalDestinoId(),
        this.interactive(),
        this.vistaCompleta()
      );

      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => {
          try {
            this.map?.invalidateSize({ animate: false });
          } catch {
            // noop
          }
        });
        this.resizeObserver.observe(hostEl);
      }
    } catch {
      // Fallback silencioso en pruebas unitarias headless / jsdom sin canvas completo
      this.map = null;
      this.layerGroup = null;
    }
  }

  private renderRed(
    origenId: string,
    destinoId: string | null,
    isInteractive: boolean,
    fullView: boolean
  ): void {
    if (!this.map || !this.layerGroup) return;

    this.layerGroup.clearLayers();

    const originPoint = BANCOS_GEO.find((b) => b.id === origenId);
    const destPoint =
      destinoId && destinoId !== origenId ? BANCOS_GEO.find((b) => b.id === destinoId) : undefined;

    if (originPoint && destPoint) {
      L.polyline(
        [
          [originPoint.lat, originPoint.lng],
          [destPoint.lat, destPoint.lng],
        ],
        {
          color: '#2A8191',
          weight: 3.5,
          dashArray: '8, 8',
          opacity: 0.85,
        }
      ).addTo(this.layerGroup);
    }

    for (const banco of BANCOS_GEO) {
      const isOrigin = banco.id === origenId;
      const isDest = !isOrigin && banco.id === destinoId;

      const pinClass = isOrigin
        ? 'bl-pin bl-pin-origin'
        : isDest
          ? 'bl-pin bl-pin-dest'
          : isInteractive
            ? 'bl-pin bl-pin-net bl-pin-clickable'
            : 'bl-pin bl-pin-net';

      const size = isOrigin ? 24 : isDest ? 22 : 18;
      const anchor = size / 2;

      const icon = L.divIcon({
        className: 'bl-pin-wrapper',
        html: `<span class="${pinClass}"></span>`,
        iconSize: [size, size],
        iconAnchor: [anchor, anchor],
      });

      const marker = L.marker([banco.lat, banco.lng], {
        icon,
        keyboard: isInteractive,
        title: banco.nombreCorto,
        zIndexOffset: isOrigin ? 1000 : isDest ? 500 : 100,
      });

      marker.bindTooltip(
        `<span class="bl-tip-title">${banco.nombreCorto}</span><span class="bl-tip-addr">${banco.direccion}</span>`,
        {
          direction: 'top',
          offset: [0, -10],
          className: 'bl-map-tooltip',
          permanent: isOrigin && !destPoint,
        }
      );

      if (isInteractive) {
        marker.on('click', () => {
          this.vistaCompleta.set(false);
          this.hospitalSelected.emit(banco.id);
        });
      }

      marker.addTo(this.layerGroup);
    }

    this.aplicarEncuadre(originPoint, destPoint, fullView);
  }

  private aplicarEncuadre(
    originPoint: BancoCatalogoItem | undefined,
    destPoint: BancoCatalogoItem | undefined,
    fullView: boolean
  ): void {
    if (!this.map) return;

    const reducedMotion = this.prefersReducedMotion();
    const shouldAnimate = !reducedMotion && this.hasFramedOnce;

    try {
      if (originPoint && destPoint) {
        const bounds = L.latLngBounds(
          [originPoint.lat, originPoint.lng],
          [destPoint.lat, destPoint.lng]
        );
        this.map.fitBounds(bounds, { padding: [55, 55], maxZoom: 15, animate: false });
      } else if (fullView) {
        const allBounds = L.latLngBounds(BANCOS_GEO.map((b) => [b.lat, b.lng] as [number, number]));
        this.map.fitBounds(allBounds, { padding: [48, 48], animate: shouldAnimate });
      } else if (originPoint) {
        if (shouldAnimate) {
          this.map.flyTo([originPoint.lat, originPoint.lng], 15, { duration: 0.65 });
        } else {
          this.map.setView([originPoint.lat, originPoint.lng], 15, { animate: false });
        }
      }
      this.hasFramedOnce = true;
    } catch {
      // Ignora si el contenedor aún tiene tamaño 0
    }
  }
}
