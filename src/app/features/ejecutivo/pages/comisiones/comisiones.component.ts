import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TesoreriaApiService } from '../../../../core/tesoreria/tesoreria-api.service';
import { ComisionLegadoResumen, MiVenta } from '../../../../core/tesoreria/tesoreria.models';
import { MtDatePipe } from '../../../../shared/pipes/mt-date.pipe';
import { AlertComponent } from '../../../../shared/ui/alert/alert.component';
import { CardComponent } from '../../../../shared/ui/card/card.component';
import { EmptyStateComponent } from '../../../../shared/ui/empty-state/empty-state.component';
import { PageHeaderComponent } from '../../../../shared/ui/page-header/page-header.component';

/** «2026-12» según el reloj de Lima. */
const mesDeLima = (fecha: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(fecha).slice(0, 7);

/**
 * Ventas propias del vendedor aliado: los contratos que originó y llegaron a activarse (BC-06 §9.7). Se cuentan desde las comisiones que genera cada
 * activación, pero **no se muestran montos ni estado de pago** (DEC-260).
 */
@Component({
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent, AlertComponent, CardComponent, MtDatePipe],
  templateUrl: './comisiones.component.html',
  styleUrl: './comisiones.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ComisionesComponent {
  private readonly api = inject(TesoreriaApiService);

  protected readonly comisiones = signal<MiVenta[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly comisionesLegado = signal<ComisionLegadoResumen[]>([]);
  protected readonly loadingLegado = signal(true);
  protected readonly errorLegado = signal<string | null>(null);

  /** Las migradas que ya vienen como contrato firmado no se cuentan dos veces. */
  protected readonly anteriores = computed(() => {
    const firmados = new Set(this.comisiones().map((v) => v.numeroContrato));
    return this.comisionesLegado().filter((c) => !firmados.has(c.numeroContrato));
  });

  protected readonly ventasDelMes = computed(() => {
    const mes = mesDeLima(new Date());
    // fechaFirma ya es una fecha de Lima: se compara como texto, sin pasar por Date.
    return this.comisiones().filter((v) => v.fechaFirma?.startsWith(mes)).length;
  });

  constructor() {
    this.cargar();
    this.cargarLegado();
  }

  private cargar(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.misVentas().subscribe({
      next: (comisiones) => {
        this.comisiones.set(comisiones);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('No se pudo cargar tus ventas.');
      }
    });
  }

  // Contratos migrados del sistema legacy (motorCalculo=LEGACY_TASA_FIJA_MIGRADO):
  // la comisión vive en Firestore (finanzas_comisiones), se consulta aparte.
  private cargarLegado(): void {
    this.loadingLegado.set(true);
    this.errorLegado.set(null);
    this.api.misComisionesLegado().subscribe({
      next: (comisiones) => {
        this.comisionesLegado.set(comisiones);
        this.loadingLegado.set(false);
      },
      error: () => {
        this.loadingLegado.set(false);
        this.errorLegado.set('No se pudo cargar tus ventas de contratos anteriores.');
      }
    });
  }
}
