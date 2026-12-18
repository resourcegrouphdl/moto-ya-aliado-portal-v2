import { MtDatePipe } from '../../../../shared/pipes/mt-date.pipe';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OriginacionApiService } from '../../../../core/originacion/originacion-api.service';
import { estadoMostradoDe, EstadoSolicitud, SolicitudResumen } from '../../../../core/originacion/originacion.models';
import { AlertComponent } from '../../../../shared/ui/alert/alert.component';
import { BadgeComponent, BadgeVariant } from '../../../../shared/ui/badge/badge.component';
import { CardComponent } from '../../../../shared/ui/card/card.component';
import { EmptyStateComponent } from '../../../../shared/ui/empty-state/empty-state.component';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { PageHeaderComponent } from '../../../../shared/ui/page-header/page-header.component';

const ESTADO_LABEL: Record<EstadoSolicitud, string> = {
  BORRADOR: 'Borrador',
  INCOMPLETA: 'Sin enviar a evaluación',
  COMPLETA: 'Completa',
  EN_EVALUACION: 'En evaluación',
  CERRADA: 'Cerrada',
  DESISTIDA: 'Desistida',
  VENCIDA: 'Vencida'
};

const ESTADO_VARIANT: Record<EstadoSolicitud, BadgeVariant> = {
  BORRADOR: 'neutral',
  INCOMPLETA: 'warning',
  COMPLETA: 'info',
  EN_EVALUACION: 'warning',
  CERRADA: 'success',
  DESISTIDA: 'error',
  VENCIDA: 'error'
};

/**
 * "Mis clientes" — solicitudes que ESTE ejecutivo registró (BC-01,
 * GET /partner/originacion/solicitudes/mis-clientes, filtrado server-side
 * por sesion.usuarioId(), nunca por un id que mande el cliente). Alcance
 * deliberado de este turno: solo lectura, sin búsqueda/filtro/paginación
 * (el legacy los tenía client-side sobre datos ya traídos — queda como
 * mejora futura barata, no bloqueante).
 */
@Component({
  selector: 'mt-clientes-page',
  standalone: true,
  imports: [MtDatePipe, RouterLink, AlertComponent, BadgeComponent, CardComponent, EmptyStateComponent, IconComponent, PageHeaderComponent],
  templateUrl: './clientes.component.html',
  styleUrl: './clientes.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ClientesComponent {
  private readonly api = inject(OriginacionApiService);

  protected readonly clientes = signal<SolicitudResumen[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly estadoLabel = ESTADO_LABEL;
  protected readonly estadoVariant = ESTADO_VARIANT;

  constructor() {
    this.cargar();
  }

  protected estadoMostrado(c: SolicitudResumen) {
    return estadoMostradoDe(c, ESTADO_LABEL, ESTADO_VARIANT);
  }

  /** BORRADOR/INCOMPLETA todavía no tienen todo lo mínimo del wizard (aval/moto/referencias) — retoman el wizard, no la pantalla de solo revisión. */
  protected esRetomable(c: SolicitudResumen): boolean {
    return c.estado === 'BORRADOR' || c.estado === 'INCOMPLETA';
  }

  /** Solicitudes que el vendedor dejó a medias, para el aviso de arriba. */
  protected readonly porCompletar = computed(() => this.clientes().filter((c) => this.esRetomable(c)));

  /** Qué falta y qué hacer — el aval es lo que más se queda sin registrar (aval rechazado/mutuo: «Cambiar aval» en el detalle). */
  protected pendienteDe(c: SolicitudResumen): { motivo: string; accion: string } {
    if (c.tieneAval === false) {
      return {
        motivo: 'Falta registrar el aval.',
        accion: 'Entra a la solicitud y agrega el aval. Si el aval no calificó o ya se avalan entre sí, usa «Cambiar aval» con otra persona.'
      };
    }
    if (!c.vehiculoMarca) {
      return { motivo: 'Falta registrar la moto.', accion: 'Entra a la solicitud y completa el paso «La moto».' };
    }
    return { motivo: 'Faltan referencias o documentos.', accion: 'Entra a la solicitud y completa los pasos pendientes.' };
  }

  protected linkDe(c: SolicitudResumen): string[] {
    return this.esRetomable(c) ? ['/ejecutivo/solicitud', c.id, 'continuar'] : ['/ejecutivo/solicitud', c.id];
  }

  private cargar(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.listarMisClientes().subscribe({
      next: (clientes) => {
        this.clientes.set(clientes);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('No se pudo cargar tu lista de clientes.');
      }
    });
  }
}
