import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RolUsuario } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { PublicLayoutComponent } from './public-layout.component';

describe('PublicLayoutComponent', () => {
  const authenticatedSignal = signal(false);
  const roleSignal = signal<RolUsuario | null>(null);

  const mockAuthService = {
    isAuthenticated: authenticatedSignal.asReadonly(),
    currentRole: roleSignal.asReadonly(),
    defaultRouteForRole: (rol: RolUsuario | null) => (rol ? '/dashboard' : '/login'),
  };

  beforeEach(async () => {
    authenticatedSignal.set(false);
    roleSignal.set(null);

    await TestBed.configureTestingModule({
      imports: [PublicLayoutComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();
  });

  it('debe incluir el botón hamburguesa, alternar el menú móvil y cerrarse con Escape o al navegar', () => {
    const fixture = TestBed.createComponent(PublicLayoutComponent);
    fixture.detectChanges();

    const toggleBtn = fixture.nativeElement.querySelector('.public-menu-toggle') as HTMLButtonElement | null;
    expect(toggleBtn).toBeTruthy();
    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.nativeElement.querySelector('.public-mobile-menu')).toBeNull();

    // Abrir menú móvil
    toggleBtn?.click();
    fixture.detectChanges();

    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('true');
    const mobileMenu = fixture.nativeElement.querySelector('.public-mobile-menu') as HTMLElement | null;
    expect(mobileMenu).toBeTruthy();
    expect(mobileMenu?.querySelectorAll('.mobile-nav-item').length).toBe(5);
    expect(mobileMenu?.textContent).toContain('Cómo funciona');
    expect(mobileMenu?.textContent).toContain('Acceso hospitales');

    // Cerrar con Escape
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.public-mobile-menu')).toBeNull();
    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('false');

    // Reabrir y cerrar al pulsar un enlace del menú móvil
    toggleBtn?.click();
    fixture.detectChanges();
    const firstLink = fixture.nativeElement.querySelector('.mobile-nav-item') as HTMLAnchorElement;
    firstLink.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.public-mobile-menu')).toBeNull();
  });
});
