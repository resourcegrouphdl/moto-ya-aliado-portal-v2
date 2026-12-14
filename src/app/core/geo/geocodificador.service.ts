/// <reference types="google.maps" />
import { Injectable } from '@angular/core';

import { environment } from '../../../environments/environment';

export interface Punto {
  latitud: number;
  longitud: number;
}

/**
 * Coordenadas del domicilio declarado a partir de la dirección escrita, sin mapa en pantalla. Solo sirven para la distancia contra la foto de
 * la verificación de domicilio (DEC-030): si Google no responde o no encuentra, devuelve `null` y la solicitud sigue igual.
 */
@Injectable({ providedIn: 'root' })
export class GeocodificadorService {
  private carga: Promise<void> | null = null;

  async buscar(direccion: string): Promise<Punto | null> {
    try {
      await this.cargarMaps();
      const { results } = await new google.maps.Geocoder().geocode({ address: direccion, region: 'pe' });
      const punto = results[0]?.geometry.location;
      return punto ? { latitud: punto.lat(), longitud: punto.lng() } : null;
    } catch {
      return null;
    }
  }

  private cargarMaps(): Promise<void> {
    if (typeof google !== 'undefined' && google.maps?.Geocoder) return Promise.resolve();
    this.carga ??= new Promise<void>((resolve, reject) => {
      (window as unknown as { __onGoogleMapsReady: () => void }).__onGoogleMapsReady = () => resolve();
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${environment.googleMapsApiKey}&libraries=geocoding&callback=__onGoogleMapsReady`;
      script.async = true;
      script.onerror = () => {
        this.carga = null;
        reject(new Error('No se pudo cargar Google Maps'));
      };
      document.head.appendChild(script);
    });
    return this.carga;
  }
}
