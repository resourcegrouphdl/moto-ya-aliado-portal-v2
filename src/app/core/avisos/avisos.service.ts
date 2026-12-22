import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { getApp } from '@angular/fire/app';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export type EstadoAvisos = 'no-disponible' | 'inactivo' | 'activando' | 'activo' | 'bloqueado' | 'error';

/** Recuerda que en este navegador se activaron los avisos (el permiso solo no basta: al cerrar sesión se dan de baja). */
const CLAVE = 'mt-avisos';

/**
 * Avisos del navegador por FCM: pide permiso, registra este navegador en motoya-api (que sabe la tienda por la sesión) y lo da de baja al salir.
 * Sin clave «Web Push» configurada, o en un navegador que no lo admite, no se ofrece nada.
 */
@Injectable({ providedIn: 'root' })
export class AvisosService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.gatewayBaseUrl}/partner/push/dispositivos`;
  private token: string | null = null;
  private escuchando = false;

  readonly estado = signal<EstadoAvisos>(this.estadoInicial());

  private estadoInicial(): EstadoAvisos {
    if (!environment.webPushKey || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return 'no-disponible';
    }
    if (Notification.permission === 'denied') return 'bloqueado';
    return Notification.permission === 'granted' && localStorage.getItem(CLAVE) ? 'activo' : 'inactivo';
  }

  /** Solo desde un toque de la persona: los navegadores ignoran el pedido de permiso que no nace de un gesto. */
  async activar(): Promise<void> {
    if (this.estado() === 'no-disponible') return;
    this.estado.set('activando');
    const permiso = await Notification.requestPermission();
    if (permiso !== 'granted') {
      this.estado.set(permiso === 'denied' ? 'bloqueado' : 'inactivo');
      return;
    }
    await this.registrar();
  }

  /** En cada entrada, si ya estaban activos: el token puede haber cambiado. */
  async renovar(): Promise<void> {
    if (this.estado() === 'activo') await this.registrar();
  }

  private async registrar(): Promise<void> {
    try {
      const { getMessaging, getToken, onMessage } = await import('@angular/fire/messaging');
      const messaging = getMessaging(getApp());
      const serviceWorkerRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
        scope: '/firebase-cloud-messaging-push-scope'
      });
      this.token = await getToken(messaging, { vapidKey: environment.webPushKey, serviceWorkerRegistration });
      await firstValueFrom(this.http.put<void>(this.url, { token: this.token, plataforma: 'WEB' }));
      localStorage.setItem(CLAVE, '1');
      this.estado.set('activo');
      if (!this.escuchando) {
        this.escuchando = true;
        // Con el portal a la vista FCM no muestra nada por su cuenta: lo mostramos igual, como notificación.
        onMessage(messaging, ({ notification, data }) => {
          void serviceWorkerRegistration.showNotification(notification?.title ?? 'Moto Ya', { body: notification?.body, data });
        });
      }
    } catch {
      this.estado.set('error');
    }
  }

  /** Antes de cerrar sesión: este navegador deja de recibir los avisos de esa tienda. Nunca falla: salir no puede depender de esto. */
  async desactivar(): Promise<void> {
    if (!localStorage.getItem(CLAVE)) return;
    localStorage.removeItem(CLAVE);
    if (this.estado() === 'activo') this.estado.set('inactivo');
    const baja = (async () => {
      const { getMessaging, deleteToken } = await import('@angular/fire/messaging');
      if (this.token) await firstValueFrom(this.http.delete<void>(this.url, { body: { token: this.token } }));
      await deleteToken(getMessaging(getApp()));
    })().catch(() => undefined);
    await Promise.race([baja, new Promise<void>((r) => setTimeout(r, 3000))]);
    this.token = null;
  }
}
