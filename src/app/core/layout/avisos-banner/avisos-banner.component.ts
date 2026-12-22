import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AvisosService } from '../../avisos/avisos.service';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';

const CLAVE_DESPUES = 'mt-avisos-despues';

/** Invita a activar los avisos; desaparece al activarlos o con «Ahora no» (hasta la próxima sesión del navegador). */
@Component({
  selector: 'mt-avisos-banner',
  standalone: true,
  imports: [ButtonComponent, IconComponent],
  templateUrl: './avisos-banner.component.html',
  styleUrl: './avisos-banner.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AvisosBannerComponent {
  protected readonly avisos = inject(AvisosService);
  private readonly pospuesto = signal(!!sessionStorage.getItem(CLAVE_DESPUES));
  protected readonly visible = computed(() => !this.pospuesto() && !['no-disponible', 'activo'].includes(this.avisos.estado()));

  constructor() {
    void this.avisos.renovar();
  }

  ahoraNo(): void {
    sessionStorage.setItem(CLAVE_DESPUES, '1');
    this.pospuesto.set(true);
  }
}
