import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';

/** De qué expediente es el archivo: decide por qué ruta de `motoya-api` se sube. */
export type ExpedienteDeTienda = { contratoId: string } | { soatId: string };

/**
 * Único camino para subir los papeles de un contrato o de una solicitud de SOAT (DEC-057): todo queda en Document
 * Management. El portal **no lo llama directo** (el gateway le cierra `/api/operaciones/**`): pasa por `motoya-api`, que
 * comprueba que el expediente sea de la tienda, resuelve dueño y autor, y el binario sube directo al bucket con una URL
 * firmada. Los de la solicitud de crédito van por `SolicitudDocumentosService`.
 */
@Injectable({ providedIn: 'root' })
export class DocumentosApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.gatewayBaseUrl}/partner`;

  /**
   * Sube el archivo y lo registra como Documento; devuelve su id. `tipo` es el tipo del expediente
   * (`tipoDocumento` en un contrato, `DNI`/`TIVE`/`VOUCHER` en SOAT).
   */
  subir(expediente: ExpedienteDeTienda, tipo: string, archivo: File): Observable<{ documentoId: string }> {
    const contrato = 'contratoId' in expediente;
    const ruta = contrato
      ? `${this.base}/contrato/contratos/${expediente.contratoId}/documentos/dm`
      : `${this.base}/soat/solicitudes/${expediente.soatId}/documentos`;
    const delTipo = contrato ? { tipoDocumento: tipo } : { tipo };
    return this.http
      .post<{ uploadUrl: string; gcsUri: string }>(`${ruta}/solicitar-subida`, {
        ...delTipo,
        nombreArchivo: archivo.name,
        contentType: archivo.type
      })
      .pipe(
        switchMap((subida) =>
          this.http.put(subida.uploadUrl, archivo, { headers: { 'Content-Type': archivo.type } }).pipe(
            map(() => subida.gcsUri)
          )
        ),
        switchMap((gcsUri) => this.http.post<{ documentoId: string }>(`${ruta}/registrar-subido`, { ...delTipo, gcsUri }))
      );
  }

  /** URL de lectura temporal de un documento del contrato (`documentoContratoId` es la fila del expediente). */
  urlDeContrato(contratoId: string, documentoContratoId: string): Observable<{ url: string }> {
    return this.http.get<{ url: string }>(`${this.base}/contrato/contratos/${contratoId}/documentos/${documentoContratoId}/url`);
  }
}
