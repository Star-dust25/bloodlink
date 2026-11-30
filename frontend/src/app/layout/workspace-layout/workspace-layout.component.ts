import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { RolUsuario } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { ScrollLockService } from '../../core/services/scroll-lock.service';
import { formatHospital, formatRol } from '../../core/utils/label.util';
import { ConfirmModalComponent } from '../../shared/ui/confirm-modal/confirm-modal.component';

interface NavItem {
  label: string;
  route: string;
  icon: 'dashboard' | 'alert' | 'plus' | 'droplet' | 'box' | 'history' | 'users' | 'bell';
  roles: readonly RolUsuario[];
}

const WORKSPACE_NAV_ITEMS: readonly NavItem[] = [
  {
    label: 'Resumen general',
    route: '/dashboard',
    icon: 'dashboard',
    roles: ['COORDINADOR', 'MEDICO', 'PERSONAL_BANCO'],
  },
  {
    label: 'Emergencias',
    route: '/emergencias',
    icon: 'alert',
    roles: ['MEDICO', 'PERSONAL_BANCO', 'COORDINADOR'],
  },
  {
    label: 'Inventario de sangre',
    route: '/inventario',
    icon: 'droplet',
    roles: ['PERSONAL_BANCO', 'COORDINADOR', 'MEDICO'],
  },
  {
    label: 'Historial de unidad',
    route: '/trazabilidad',
    icon: 'history',
    roles: ['COORDINADOR', 'PERSONAL_BANCO'],
  },
  {
    label: 'Donantes voluntarios',
    route: '/donantes',
    icon: 'users',
    roles: ['COORDINADOR', 'PERSONAL_BANCO'],
  },
  {
    label: 'Alertas y avisos',
    route: '/notificaciones',
    icon: 'bell',
    roles: ['COORDINADOR', 'PERSONAL_BANCO', 'MEDICO'],
  },
];

@Component({
  selector: 'app-workspace-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ConfirmModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="workspace-shell">
      <aside class="sidebar no-print" [class.open]="mobileMenuOpen()">
        <div class="sidebar-top">
          <a routerLink="/" class="sidebar-brand" (click)="closeMobileMenu()">BloodLink</a>
          <button
            type="button"
            class="mobile-toggle"
            (click)="toggleMobileMenu()"
            [attr.aria-expanded]="mobileMenuOpen()"
            aria-label="Alternar menú"
          >
            @if (mobileMenuOpen()) {
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M18 6L6 18M6 6L18 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
              </svg>
              <span>Cerrar</span>
            } @else {
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 7H20M4 12H20M4 17H20" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
              </svg>
              <span>Menú</span>
            }
          </button>
        </div>

        <nav class="sidebar-nav" aria-label="Navegación institucional">
          @for (item of visibleNavItems(); track item.route) {
            <a
              class="nav-link"
              [routerLink]="item.route"
              routerLinkActive="active"
              (click)="closeMobileMenu()"
            >
              <span>{{ item.label }}</span>
            </a>
          }
        </nav>

        @if (auth.currentUser(); as user) {
          <div class="sidebar-user">
            <div class="user-name">{{ user.nombreCompleto }}</div>
            <div class="user-role">{{ formatRolLabel(user.rol) }}</div>
            <div class="user-hospital">{{ formatHospitalLabel(user.hospitalId) }}</div>
            <button type="button" class="logout-btn" (click)="solicitarCerrarSesion()">
              Cerrar sesión
            </button>
          </div>
        }
      </aside>

      <div class="workspace-content">
        <main class="workspace-main">
          <router-outlet />
        </main>
      </div>

      <app-confirm-modal
        [open]="confirmandoSalida()"
        icon="logout"
        [centered]="true"
        confirmTone="dark"
        title="¿Cerrar sesión?"
        message="Tendrás que volver a ingresar tus credenciales para acceder a BloodLink."
        cancelLabel="Seguir aquí"
        confirmLabel="Cerrar sesión"
        (cancel)="cancelarCerrarSesion()"
        (confirm)="confirmarCerrarSesion()"
      />
    </div>
  `,
  styles: [`
    .workspace-shell {
      min-height: 100vh;
      display: flex;
      background-color: var(--bg-canvas);
    }
    .sidebar {
      width: 254px;
      margin: 1rem 0 1rem 1rem;
      position: sticky;
      top: 1rem;
      height: calc(100dvh - 2rem);
      max-height: calc(100dvh - 2rem);
      border-radius: var(--radius-card);
      background-color: var(--brand-ink);
      color: var(--text-on-ink);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      padding: 1.35rem 1.15rem;
      flex-shrink: 0;
      box-shadow: var(--shadow-soft);
    }
    .sidebar-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 0.3rem;
    }
    .sidebar-brand {
      display: inline-block;
      padding-inline: 0.85rem;
      font-size: 1.65rem;
      font-weight: 900;
      letter-spacing: -0.02em;
      line-height: 1.1;
      color: var(--text-on-ink);
    }
    .mobile-toggle {
      display: none;
      align-items: center;
      justify-content: center;
      gap: 0.4rem;
      min-height: 44px;
      min-width: 44px;
      background: rgba(250, 248, 242, 0.12);
      color: var(--text-on-ink);
      border: 1px solid rgba(250, 248, 242, 0.25);
      padding: 0.45rem 0.95rem;
      font-size: 0.86rem;
      font-weight: 700;
      border-radius: var(--radius-pill);
      cursor: pointer;
    }
    .sidebar-nav {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      scrollbar-width: thin;
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      margin: 1.35rem 0 0;
    }
    .sidebar-nav a.nav-link {
      display: flex;
      align-items: center;
      width: 100%;
      color: rgba(250, 248, 242, 0.84);
      padding: 0.85rem 1.15rem;
      border-radius: var(--radius-pill);
      font-size: 1.04rem;
      line-height: 1.3;
      font-weight: 700;
      white-space: nowrap;
    }
    .sidebar-nav a.nav-link:hover {
      background-color: rgba(250, 248, 242, 0.1);
      color: #FFFFFF;
      opacity: 1;
    }
    .sidebar-nav a.nav-link.active {
      background-color: var(--brand-yellow);
      color: var(--brand-ink);
      font-weight: 800;
    }
    .sidebar-user {
      flex-shrink: 0;
      margin-top: 0.75rem;
      padding: 0.95rem 1rem;
      border-radius: var(--radius-subcard);
      background-color: rgba(250, 248, 242, 0.08);
      display: flex;
      flex-direction: column;
      gap: 0.22rem;
    }
    .user-name {
      font-size: 1.02rem;
      font-weight: 800;
      color: #FFFFFF;
    }
    .user-role {
      font-size: 0.9rem;
      font-weight: 700;
      color: var(--brand-yellow);
    }
    .user-hospital {
      font-size: 0.88rem;
      font-weight: 600;
      color: rgba(250, 248, 242, 0.78);
    }
    .logout-btn {
      margin-top: 0.55rem;
      min-height: 44px;
      padding: 0.5rem 0.9rem;
      background: rgba(250, 248, 242, 0.12);
      color: #FFFFFF;
      border: none;
      border-radius: var(--radius-pill);
      font-size: 0.84rem;
      font-weight: 700;
      cursor: pointer;
    }
    .logout-btn:hover {
      background-color: rgba(250, 248, 242, 0.22);
    }
    .workspace-content { flex: 1; min-width: 0; }
    .workspace-main {
      max-width: 1240px;
      margin: 0 auto;
      padding: 1.25rem 2.25rem 2.5rem;
    }
    @media (max-width: 900px) {
      .workspace-shell { flex-direction: column; min-width: 0; }
      .sidebar {
        position: sticky;
        top: 0;
        z-index: 900;
        width: 100%;
        height: auto;
        max-height: none;
        overflow: visible;
        margin: 0;
        border-radius: 0 0 20px 20px;
        padding: 0.75rem 1rem;
      }
      .sidebar-brand {
        padding-inline: 0.35rem;
        font-size: 1.45rem;
      }
      .mobile-toggle { display: inline-flex; }
      .sidebar-nav, .sidebar-user { display: none; }
      .sidebar.open {
        position: fixed;
        inset: 0;
        z-index: 1050;
        width: 100%;
        height: 100dvh;
        max-height: 100dvh;
        border-radius: 0;
        overflow-y: auto;
        padding: 0.9rem 1.15rem calc(1.25rem + env(safe-area-inset-bottom));
        justify-content: flex-start;
      }
      .sidebar.open .sidebar-nav {
        display: flex;
        flex: 1 0 auto;
        overflow: visible;
        margin: 1rem 0;
      }
      .sidebar.open .sidebar-user {
        display: flex;
        margin-top: auto;
      }
      .workspace-main { padding: 1.1rem 1rem 2.25rem; }
    }
    @media (max-width: 480px) {
      .workspace-main { padding: 0.9rem 0.85rem 2rem; }
    }
  `],
})
export class WorkspaceLayoutComponent {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly scrollLock = inject(ScrollLockService);

  protected readonly mobileMenuOpen = signal(false);
  protected readonly confirmandoSalida = signal(false);
  protected readonly formatRolLabel = formatRol;
  protected readonly formatHospitalLabel = formatHospital;

  protected readonly visibleNavItems = computed(() => {
    const rol = this.auth.currentRole();
    if (!rol) return [];
    return WORKSPACE_NAV_ITEMS.filter((item) => item.roles.includes(rol));
  });

  constructor() {
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.closeMobileMenu();
      });

    effect((onCleanup) => {
      if (this.mobileMenuOpen()) {
        this.scrollLock.lock();
        onCleanup(() => this.scrollLock.unlock());
      }
    });
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update((v) => !v);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  solicitarCerrarSesion(): void {
    this.closeMobileMenu();
    this.confirmandoSalida.set(true);
  }

  cancelarCerrarSesion(): void {
    this.confirmandoSalida.set(false);
  }

  confirmarCerrarSesion(): void {
    this.confirmandoSalida.set(false);
    this.auth.logout();
  }
}
