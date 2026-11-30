import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DatePickerComponent } from './date-picker.component';

@Component({
  standalone: true,
  imports: [DatePickerComponent],
  template: `
    <app-date-picker
      [value]="fecha()"
      [placement]="placement()"
      label="Fecha de prueba"
      (valueChange)="fecha.set($event)"
    />
  `,
})
class DatePickerHostComponent {
  readonly fecha = signal('2026-11-15');
  readonly placement = signal<'auto' | 'top' | 'bottom'>('auto');
}

describe('DatePickerComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DatePickerHostComponent],
    }).compileComponents();
  });

  it('debe abrir por clic, navegar entre meses y emitir ISO YYYY-MM-DD al elegir un día', () => {
    const fixture = TestBed.createComponent(DatePickerHostComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('input[type="date"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.dp-popover')).toBeNull();

    const trigger = fixture.nativeElement.querySelector('.dp-trigger') as HTMLButtonElement;
    expect(trigger.textContent).toContain('15 nov 2026');

    trigger.click();
    fixture.detectChanges();

    const popover = fixture.nativeElement.querySelector('.dp-popover') as HTMLElement;
    expect(popover).toBeTruthy();
    expect(popover.textContent).toContain('Noviembre 2026');

    // Navegar al mes siguiente (Diciembre 2026)
    const nextBtn = popover.querySelector('button[aria-label="Mes siguiente"]') as HTMLButtonElement;
    nextBtn.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.dp-month-title')?.textContent).toContain('Diciembre 2026');

    // Elegir día 20 de diciembre
    const day20 = fixture.nativeElement.querySelector(
      'button.dp-day[aria-label="20 de Diciembre de 2026"]'
    ) as HTMLButtonElement;
    day20.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.fecha()).toBe('2026-12-20');
    expect(fixture.nativeElement.querySelector('.dp-popover')).toBeNull();
    expect(trigger.textContent).toContain('20 dic 2026');
  });

  it('debe seleccionar hoy con el botón "Hoy" y cerrarse al presionar Escape', () => {
    const fixture = TestBed.createComponent(DatePickerHostComponent);
    fixture.detectChanges();

    const trigger = fixture.nativeElement.querySelector('.dp-trigger') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.dp-popover')).toBeTruthy();

    // Cerrar con Escape sin cambiar fecha
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.dp-popover')).toBeNull();
    expect(fixture.componentInstance.fecha()).toBe('2026-11-15');

    // Reabrir y pulsar "Hoy"
    trigger.click();
    fixture.detectChanges();
    const todayBtn = fixture.nativeElement.querySelector('.dp-today-btn') as HTMLButtonElement;
    todayBtn.click();
    fixture.detectChanges();

    const now = new Date();
    const expectedIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    expect(fixture.componentInstance.fecha()).toBe(expectedIso);
    expect(fixture.nativeElement.querySelector('.dp-popover')).toBeNull();
  });

  it('debe abrir hacia arriba (.dp-popover-top) con placement="top" o "auto" sin espacio abajo', () => {
    const fixture = TestBed.createComponent(DatePickerHostComponent);
    fixture.detectChanges();

    const trigger = fixture.nativeElement.querySelector('.dp-trigger') as HTMLButtonElement;

    // 1. placement="top" explícito
    fixture.componentInstance.placement.set('top');
    fixture.detectChanges();
    trigger.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.dp-popover')?.classList.contains('dp-popover-top')).toBe(true);

    // Cerrar para probar modo 'auto'
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    // 2. placement="auto" con spaceBelow < 340 y spaceAbove > spaceBelow
    fixture.componentInstance.placement.set('auto');
    fixture.detectChanges();
    trigger.getBoundingClientRect = () =>
      ({
        top: 520,
        bottom: 574,
        left: 20,
        right: 260,
        width: 240,
        height: 54,
        x: 20,
        y: 520,
        toJSON: () => ({}),
      }) as DOMRect;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 700 });

    trigger.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.dp-popover')?.classList.contains('dp-popover-top')).toBe(true);
  });
});
