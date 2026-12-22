import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router } from '@angular/router';
import { filter, map, take } from 'rxjs/operators';
import { AuthService } from '../auth/auth.service';

/** Destino de un aviso (`/avisos?solicitud=…&contrato=…`): el administrador va al contrato; el vendedor, a la solicitud. */
export const avisoEnlaceGuard: CanActivateFn = (route) => {
  const router = inject(Router);
  const solicitud = route.queryParamMap.get('solicitud');
  const contrato = route.queryParamMap.get('contrato');

  return toObservable(inject(AuthService).rol).pipe(
    filter((rol) => rol !== undefined),
    take(1),
    map((rol) => {
      const admin = rol === 'ADMINISTRADOR_ALIADO';
      if (admin && contrato) return router.createUrlTree(['/administrador/contratos', contrato]);
      if (solicitud) return router.createUrlTree([admin ? '/administrador/solicitud' : '/ejecutivo/solicitud', solicitud]);
      return router.createUrlTree(['/']);
    })
  );
};
