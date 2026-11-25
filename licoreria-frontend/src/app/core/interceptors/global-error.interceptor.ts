import { Injectable, NgZone } from '@angular/core';
import {
  HttpInterceptor,
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpErrorResponse,
} from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ToastrService } from 'ngx-toastr';
import { Router } from '@angular/router';

@Injectable()
export class GlobalErrorInterceptor implements HttpInterceptor {
  constructor(
    private toastr: ToastrService,
    private ngZone: NgZone,
    private router: Router,
  ) {}

  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    return next.handle(request).pipe(
      catchError((error: HttpErrorResponse) => {
        // No mostrar toast para errores de product-images
        // (se manejan localmente en inventario.ts con catchError)
        if (error.url?.includes('/product-images/')) {
          return throwError(() => error);
        }

        const isAuthenticationRequest =
          request.url.includes('/api/auth/login') || request.url.includes('/api/auth/register');

        if (error.status === 401 && isAuthenticationRequest) {
          return throwError(() => error);
        }

        if (error.status === 401 && localStorage.getItem('token')) {
          localStorage.removeItem('token');
          sessionStorage.removeItem('token');
          sessionStorage.removeItem('externalStore');

          this.ngZone.run(() => {
            const positionClass =
              typeof window !== 'undefined' && window.innerWidth <= 768
                ? 'toast-top-center'
                : 'toast-top-right';
            this.toastr.warning(
              'Tu sesión ha expirado. Inicia sesión nuevamente.',
              'Sesión expirada',
              { positionClass },
            );

            if (this.router.url.split(/[?#]/)[0] !== '/login') {
              void this.router.navigate(['/login']).catch((navigationError: unknown) => {
                console.error(
                  'No se pudo redirigir al inicio de sesión tras expirar la sesión.',
                  navigationError,
                );
              });
            }
          });

          return throwError(() => error);
        }

        let errorMessage = 'Error desconocido';

        if (error.error instanceof ErrorEvent) {
          // Error del cliente
          errorMessage = error.error.message;
        } else {
          // Error del servidor
          if (error.error?.message) {
            errorMessage = error.error.message;
          } else {
            switch (error.status) {
              case 400:
                errorMessage = 'Solicitud inválida';
                break;
              case 403:
                errorMessage = 'No tienes permiso para acceder a este recurso';
                break;
              case 404:
                errorMessage = 'Recurso no encontrado';
                break;
              case 500:
                errorMessage = 'Error interno del servidor';
                break;
              default:
                errorMessage = `Error: ${error.status} ${error.statusText}`;
            }
          }
        }

        // Ejecutar toastr dentro de Angular zone para evitar ExpressionChangedAfterItHasBeenCheckedError
        this.ngZone.run(() => {
          this.toastr.error(errorMessage, 'Error');
        });

        return throwError(() => error);
      }),
    );
  }
}
