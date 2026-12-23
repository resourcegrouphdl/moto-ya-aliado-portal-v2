import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SoatApiService } from '../../../../core/soat/soat-api.service';
import { CalculoDeSoat } from '../../../../core/soat/soat.models';
import { MtDatePipe } from '../../../../shared/pipes/mt-date.pipe';
import { AlertComponent } from '../../../../shared/ui/alert/alert.component';
import { ButtonComponent } from '../../../../shared/ui/button/button.component';
import { CardComponent } from '../../../../shared/ui/card/card.component';
import { InputComponent } from '../../../../shared/ui/input/input.component';
import { PageHeaderComponent } from '../../../../shared/ui/page-header/page-header.component';
import { soles } from './soat.util';

/** Las cuotas de un precio de SOAT, sin crear nada: para contestarle al cliente en el momento. */
@Component({
  selector: 'mt-soat-calculadora-page',
  standalone: true,
  imports: [FormsModule, MtDatePipe, AlertComponent, ButtonComponent, CardComponent, InputComponent, PageHeaderComponent],
  template: `
    <mt-page-header title="Calculadora SOAT" description="Escribe el precio del SOAT y mira las cuotas. No se guarda nada." />

    <mt-card>
      <form class="cal-form" (ngSubmit)="calcular()" autocomplete="off">
        <mt-input label="Precio del SOAT (S/)" inputmode="decimal" [ngModel]="precio()" (ngModelChange)="precio.set($event)" name="precio" />
        <mt-button type="submit" [disabled]="numero() === null || cargando()">{{ cargando() ? 'Calculando…' : 'Calcular' }}</mt-button>
      </form>
    </mt-card>

    @if (error()) {
      <mt-alert variant="error" title="No se pudo calcular">{{ error() }}</mt-alert>
    }
    @if (aviso()) {
      <p class="cal-nota" role="status">{{ aviso() }}</p>
    }

    @if (calculo(); as c) {
      <mt-card>
        @if (c.sinCreditoPor) {
          <p>Al contado: <strong>{{ soles(c.plan.precio) }}</strong></p>
          <p class="cal-nota">Sin cuotas: {{ c.sinCreditoPor }}</p>
        } @else {
          <p>Al contado <strong>{{ soles(c.plan.precio) }}</strong> · Inicial <strong>{{ soles(c.plan.inicial!) }}</strong></p>
          <ol class="cal-cuotas" data-testid="cuotas">
            @for (q of c.plan.cuotas; track q.numero) {
              <li>
                <span>Cuota {{ q.numero }}</span>
                <span class="cal-nota">{{ q.fecha | mtDate }}</span>
                <strong>{{ soles(q.monto) }}</strong>
              </li>
            }
          </ol>
          <p>Total a crédito <strong>{{ soles(c.plan.totalPagado!) }}</strong></p>
          <p class="cal-nota">Fechas referenciales: se fijan al activar el SOAT. Sujeto a evaluación.</p>
        }
        <div class="cal-acciones">
          <mt-button variant="secondary" (click)="copiar(c.mensaje)">Copiar para enviar</mt-button>
          <a class="cal-wsp" [href]="enlace(c.mensaje)" target="_blank" rel="noopener">Enviar por WhatsApp</a>
        </div>
      </mt-card>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      max-width: 34rem;
    }
    .cal-form {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }
    .cal-form mt-input {
      flex: 1 1 12rem;
    }
    .cal-cuotas {
      margin: var(--space-3) 0;
      padding: 0;
      list-style: none;
      font-variant-numeric: tabular-nums;
    }
    .cal-cuotas li {
      display: grid;
      grid-template-columns: 1fr auto 6.5rem;
      gap: var(--space-3);
      padding: var(--space-2) 0;
      border-bottom: 1px solid var(--color-border);
      text-align: right;
    }
    .cal-cuotas li span:first-child {
      text-align: left;
    }
    .cal-nota {
      color: var(--color-text-muted);
    }
    .cal-acciones {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4);
    }
    .cal-wsp {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      font-weight: 600;
      touch-action: manipulation;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SoatCalculadoraComponent {
  private readonly api = inject(SoatApiService);

  protected readonly soles = soles;
  protected readonly precio = signal('');
  protected readonly calculo = signal<CalculoDeSoat | null>(null);
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);
  protected readonly numero = computed(() => {
    const n = Number(String(this.precio()).replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  });

  protected enlace(mensaje: string): string {
    return `https://wa.me/?text=${encodeURIComponent(mensaje)}`;
  }

  protected calcular(): void {
    const precio = this.numero();
    if (precio === null || this.cargando()) return;
    this.cargando.set(true);
    this.error.set(null);
    this.aviso.set(null);
    this.api.calcular(precio).subscribe({
      next: (c) => {
        this.calculo.set(c);
        this.cargando.set(false);
      },
      error: (e: { error?: { detail?: string } }) => {
        this.cargando.set(false);
        this.calculo.set(null);
        this.error.set(e.error?.detail ?? 'Inténtalo de nuevo.');
      }
    });
  }

  protected copiar(texto: string): void {
    navigator.clipboard.writeText(texto).then(
      () => this.aviso.set('Copiado.'),
      () => this.aviso.set('No se pudo copiar.')
    );
  }
}
