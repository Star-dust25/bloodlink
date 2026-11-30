import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

interface CalendarDay {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  disabled: boolean;
  ariaLabel: string;
}

const WEEKDAYS_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'] as const;

const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

export function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalIsoDate(iso?: string | null): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map((n) => Number.parseInt(n, 10));
  const parsed = new Date(y, m - 1, d, 12, 0, 0);
  if (
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== m - 1 ||
    parsed.getDate() !== d
  ) {
    return null;
  }
  return parsed;
}

@Component({
  selector: 'app-date-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'dp-host',
    '(document:click)': 'onDocumentClick()',
    '(document:keydown.escape)': 'onEscape($event)',
    '(window:resize)': 'onWindowResize()',
  },
  template: `
    <button
      #triggerBtn
      type="button"
      class="dp-trigger tabular"
      [class.dp-open]="abierto()"
      [class.dp-invalid]="invalid()"
      [disabled]="disabled()"
      aria-haspopup="dialog"
      [attr.aria-label]="label()"
      [attr.aria-expanded]="abierto()"
      (click)="toggle($event)"
    >
      <span [class.inv-muted-val]="!displayText()">
        {{ displayText() || placeholder() }}
      </span>
      <span class="dp-icon" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <rect x="3" y="5" width="18" height="16" rx="3" stroke="currentColor" stroke-width="2" />
          <path d="M16 3V7M8 3V7M3 10H21" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </span>
    </button>

    @if (abierto()) {
      <div
        class="dp-popover"
        [class.dp-popover-top]="resolvedPlacement() === 'top'"
        [class.dp-popover-right]="alignRight()"
        role="dialog"
        [attr.aria-label]="label()"
        (click)="$event.stopPropagation()"
      >
        <div class="dp-header">
          <button
            type="button"
            class="dp-nav-btn"
            aria-label="Mes anterior"
            (click)="cambiarMes(-1)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>

          <span class="dp-month-title">{{ monthTitle() }}</span>

          <button
            type="button"
            class="dp-nav-btn"
            aria-label="Mes siguiente"
            (click)="cambiarMes(1)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M9 18L15 12L9 6" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </div>

        <div class="dp-weekdays" aria-hidden="true">
          @for (wd of weekdays; track wd) {
            <span>{{ wd }}</span>
          }
        </div>

        <div class="dp-grid tabular">
          @for (cell of calendarDays(); track cell.iso) {
            <button
              type="button"
              class="dp-day"
              [class.dp-outside]="!cell.inCurrentMonth"
              [class.dp-today]="cell.isToday"
              [class.dp-selected]="cell.isSelected"
              [disabled]="cell.disabled"
              [attr.aria-label]="cell.ariaLabel"
              [attr.aria-pressed]="cell.isSelected"
              (click)="seleccionarDia(cell)"
            >
              {{ cell.day }}
            </button>
          }
        </div>

        <div class="dp-footer">
          <button
            type="button"
            class="dp-today-btn"
            [disabled]="todayDisabled()"
            (click)="seleccionarHoy()"
          >
            Hoy
          </button>
        </div>
      </div>
    }
  `,
})
export class DatePickerComponent {
  readonly value = input.required<string>();
  readonly label = input<string>('Seleccionar fecha');
  readonly placeholder = input<string>('Seleccionar fecha');
  readonly placement = input<'auto' | 'top' | 'bottom'>('auto');
  readonly minDate = input<string | null>(null);
  readonly maxDate = input<string | null>(null);
  readonly invalid = input<boolean>(false);
  readonly disabled = input<boolean>(false);
  readonly valueChange = output<string>();

  protected readonly triggerBtn = viewChild<ElementRef<HTMLButtonElement>>('triggerBtn');
  protected readonly weekdays = WEEKDAYS_ES;
  protected readonly abierto = signal(false);
  protected readonly resolvedPlacement = signal<'top' | 'bottom'>('bottom');
  protected readonly alignRight = signal(false);

  private readonly now = new Date();
  protected readonly viewYear = signal(this.now.getFullYear());
  protected readonly viewMonth = signal(this.now.getMonth());

  protected readonly displayText = computed(() => {
    const parsed = parseLocalIsoDate(this.value());
    if (!parsed) return '';
    return `${parsed.getDate()} ${MONTHS_SHORT_ES[parsed.getMonth()]} ${parsed.getFullYear()}`;
  });

  protected readonly monthTitle = computed(
    () => `${MONTHS_ES[this.viewMonth()]} ${this.viewYear()}`
  );

  protected readonly todayIso = computed(() => formatLocalIsoDate(new Date()));

  protected readonly todayDisabled = computed(() => this.isOutOfRange(this.todayIso()));

  protected readonly calendarDays = computed<CalendarDay[]>(() => {
    const year = this.viewYear();
    const month = this.viewMonth();
    const selectedIso = this.value();
    const today = this.todayIso();

    const firstOfMonth = new Date(year, month, 1, 12, 0, 0);
    // Lunes = 0, Martes = 1, ..., Domingo = 6
    const offset = (firstOfMonth.getDay() + 6) % 7;
    const gridStart = new Date(year, month, 1 - offset, 12, 0, 0);

    const days: CalendarDay[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + i,
        12,
        0,
        0
      );
      const iso = formatLocalIsoDate(d);
      const inCurrentMonth = d.getMonth() === month && d.getFullYear() === year;
      days.push({
        iso,
        day: d.getDate(),
        inCurrentMonth,
        isToday: iso === today,
        isSelected: iso === selectedIso,
        disabled: this.isOutOfRange(iso),
        ariaLabel: `${d.getDate()} de ${MONTHS_ES[d.getMonth()]} de ${d.getFullYear()}`,
      });
    }
    return days;
  });

  toggle(event: Event): void {
    event.stopPropagation();
    if (this.disabled()) return;
    const next = !this.abierto();
    if (next) {
      const ref = parseLocalIsoDate(this.value()) ?? new Date();
      this.viewYear.set(ref.getFullYear());
      this.viewMonth.set(ref.getMonth());
      this.recalcularPlacement();
    }
    this.abierto.set(next);
  }

  onWindowResize(): void {
    if (this.abierto() && this.placement() === 'auto') {
      this.recalcularPlacement();
    }
  }

  private recalcularPlacement(): void {
    const pref = this.placement();
    if (pref !== 'auto') {
      this.resolvedPlacement.set(pref);
      return;
    }

    const trigger = this.triggerBtn()?.nativeElement;
    if (!trigger || typeof window === 'undefined') {
      this.resolvedPlacement.set('bottom');
      return;
    }

    const rect = trigger.getBoundingClientRect();
    this.alignRight.set(rect.left + 304 > window.innerWidth - 16 && rect.right >= 280);
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    if (spaceBelow < 340 && spaceAbove > spaceBelow) {
      this.resolvedPlacement.set('top');
    } else {
      this.resolvedPlacement.set('bottom');
    }
  }

  cambiarMes(delta: number): void {
    const target = new Date(this.viewYear(), this.viewMonth() + delta, 1, 12, 0, 0);
    this.viewYear.set(target.getFullYear());
    this.viewMonth.set(target.getMonth());
  }

  seleccionarDia(cell: CalendarDay): void {
    if (cell.disabled) return;
    this.valueChange.emit(cell.iso);
    this.abierto.set(false);
  }

  seleccionarHoy(): void {
    const today = this.todayIso();
    if (this.isOutOfRange(today)) return;
    this.valueChange.emit(today);
    this.abierto.set(false);
  }

  onDocumentClick(): void {
    if (this.abierto()) {
      this.abierto.set(false);
    }
  }

  onEscape(event: Event): void {
    if (!this.abierto()) return;
    event.stopPropagation();
    this.abierto.set(false);
  }

  private isOutOfRange(iso: string): boolean {
    const min = this.minDate();
    const max = this.maxDate();
    if (min && iso < min) return true;
    if (max && iso > max) return true;
    return false;
  }
}
