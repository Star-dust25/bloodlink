import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ScrollLockService } from './scroll-lock.service';

describe('ScrollLockService', () => {
  let service: ScrollLockService;
  let doc: Document;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ScrollLockService);
    doc = TestBed.inject(DOCUMENT);
    doc.documentElement.classList.remove('modal-scroll-locked');
    doc.body.classList.remove('modal-scroll-locked');
  });

  it('debe bloquear y desbloquear correctamente con contador de referencia para modales encadenados', () => {
    expect(doc.documentElement.classList.contains('modal-scroll-locked')).toBe(false);
    expect(doc.body.classList.contains('modal-scroll-locked')).toBe(false);

    service.lock();
    expect(doc.documentElement.classList.contains('modal-scroll-locked')).toBe(true);
    expect(doc.body.classList.contains('modal-scroll-locked')).toBe(true);

    // Segundo lock (modal encadenado)
    service.lock();
    service.unlock();
    // Debe seguir bloqueado mientras quede un lock activo
    expect(doc.documentElement.classList.contains('modal-scroll-locked')).toBe(true);
    expect(doc.body.classList.contains('modal-scroll-locked')).toBe(true);

    service.unlock();
    expect(doc.documentElement.classList.contains('modal-scroll-locked')).toBe(false);
    expect(doc.body.classList.contains('modal-scroll-locked')).toBe(false);

    // Unlock extra no debe arrojar error
    service.unlock();
    expect(doc.documentElement.classList.contains('modal-scroll-locked')).toBe(false);
  });
});
