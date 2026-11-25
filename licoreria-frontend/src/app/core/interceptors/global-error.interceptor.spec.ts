import { HttpErrorResponse, HttpHandler, HttpRequest } from '@angular/common/http';
import { NgZone } from '@angular/core';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { throwError } from 'rxjs';
import { vi } from 'vitest';
import { GlobalErrorInterceptor } from './global-error.interceptor';

describe('GlobalErrorInterceptor', () => {
  let interceptor: GlobalErrorInterceptor;
  let toastr: { warning: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  let router: { url: string; navigate: ReturnType<typeof vi.fn> };
  let originalWidth: number;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    originalWidth = window.innerWidth;

    toastr = {
      warning: vi.fn(),
      error: vi.fn(),
    };
    router = {
      url: '/tienda/1/movimientos',
      navigate: vi.fn().mockResolvedValue(true),
    };

    interceptor = new GlobalErrorInterceptor(
      toastr as unknown as ToastrService,
      { run: (callback: () => void) => callback() } as unknown as NgZone,
      router as unknown as Router,
    );
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it('should redirect and notify on a 401 response that includes a message', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    localStorage.setItem('token', 'expired-token');

    const request = new HttpRequest('GET', '/api/transactions');
    const next: HttpHandler = {
      handle: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 401,
              error: { message: 'Token expirado' },
              url: request.url,
            }),
        ),
    };

    interceptor.intercept(request, next).subscribe({ error: () => undefined });

    expect(localStorage.getItem('token')).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
    expect(toastr.warning).toHaveBeenCalledWith(
      'Tu sesión ha expirado. Inicia sesión nuevamente.',
      'Sesión expirada',
      { positionClass: 'toast-top-center' },
    );
  });

  it('should not treat invalid login credentials as an expired session', () => {
    localStorage.setItem('token', 'existing-token');

    const request = new HttpRequest('POST', '/api/auth/login', {});
    const next: HttpHandler = {
      handle: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 401,
              error: { message: 'Credenciales inválidas' },
              url: request.url,
            }),
        ),
    };

    interceptor.intercept(request, next).subscribe({ error: () => undefined });

    expect(localStorage.getItem('token')).toBe('existing-token');
    expect(router.navigate).not.toHaveBeenCalled();
    expect(toastr.warning).not.toHaveBeenCalled();
  });
});
