// Espeja los DTOs reales de motoya-api (com.motoya.api.contrato) — BC-03
// Contratos, expuestos bajo /partner/contrato/contratos para el pool tienda.
export type Canal = 'TIENDA_ALIADA' | 'VENTA_DIRECTA';
export type EstadoFormalizacion = 'GENERADO' | 'PENDIENTE_DOCUMENTOS' | 'PENDIENTE_FIRMA' | 'FIRMADO' | 'CANCELADO';
export type EstadoCredito = 'ACTIVO' | 'LIQUIDADO' | 'REFINANCIADO' | 'EN_PROCESO_JUDICIAL' | 'CASTIGADO';
export type TipoDocumentoContrato = 'BOUCHER' | 'FACTURA' | 'EVIDENCIA_FIRMA' | 'TIVE' | 'SOAT' | 'PLACA' | 'ACTA_ENTREGA';
export type EstadoDocumento = 'PENDIENTE' | 'VALIDADO' | 'RECHAZADO';

export interface ContratoResumen {
  id: string;
  numeroContrato: string;
  canal: Canal;
  evaluacionId: string;
  productoCreditoId: string;
  tiendaId: string | null;
  fuenteFondeoId: string | null;
  precioVehiculo: number | null;
  inicialEsperada: number | null;
  estadoFormalizacion: EstadoFormalizacion;
  estadoCredito: EstadoCredito | null;
  motorCalculo: string;
  fechaFirma: string | null;
  documentoUrl: string | null;
  creadoPor: string;
  creadoEn: string;
  vendedorNombre: string | null;
  /** Solo viene en la lista de contratos de la tienda. */
  titularNombre: string | null;
  /** Vehículo tal como quedó registrado en la venta (BC-01) — para cotejar contra lo que se tipea al subir la factura. Null si no se pudo resolver. */
  vehiculoReferencia: VehiculoReferencia | null;
}

export interface VehiculoReferencia {
  marca: string;
  modelo: string;
  anio: number;
  color: string | null;
  numeroChasis: string | null;
  precioVehiculo: number;
}

export interface DocumentoContrato {
  id: string;
  contratoId: string;
  tipoDocumento: TipoDocumentoContrato;
  /**
   * El Documento de Document Management (DEC-057): la URL de lectura se pide al abrirlo (`urlLectura`) porque
   * el enlace vence. `null` en un documento anterior a la fecha de corte (2026-09-28).
   */
  documentoId: string | null;
  monto: number | null;
  estado: EstadoDocumento;
  subidoPor: string;
  subidoEn: string;
  validadoPor: string | null;
  validadoEn: string | null;
  notas: string | null;
  /** Solo pobladas para FACTURA. */
  numeroChasis: string | null;
  color: string | null;
  marca: string | null;
  modelo: string | null;
  anio: number | null;
  numeroMotor: string | null;
}

export interface CuotaAmortizacion {
  numero: number;
  fechaVencimiento: string;
  saldoInicial: number;
  interes: number;
  amortizacionCapital: number;
  cuotaTotal: number;
  saldoFinal: number;
}

/** Espeja CronogramaVersion de motoya-api — gap cerrado 2026-07-21: antes solo existía bajo /admin/**, la tienda no podía ver el cronograma. */
export interface CronogramaVersion {
  id: string;
  contratoId: string;
  productoCreditoId: string;
  numeroVersion: number;
  montoFinanciado: number;
  teaAnual: number;
  baseDiasAnio: number;
  frecuencia: 'SEMANAL' | 'MENSUAL';
  numeroPeriodos: number;
  fechaDesembolso: string;
  tasaPeriodica: number;
  cuotaBase: number;
  tcea: number;
  tceaConvergioCorrectamente: boolean;
  totalIntereses: number;
  totalAPagar: number;
  vigenteDesde: string;
  vigenteHasta: string | null;
  cuotas: CuotaAmortizacion[];
}

// La solicitud de subida firmada de contrato se retiró (fase D, 2026-09-28): todo el expediente entra por
// Document Management — ver core/documentos/documentos-api.service.ts.

/** Resultado best-effort del OCR de una factura de vehículo — ver DocumentAiFacturaVehiculoClient (backend). */
export interface DatosFacturaVehiculoExtraidos {
  marca: string | null;
  modelo: string | null;
  anio: number | null;
  color: string | null;
  numeroMotor: string | null;
  numeroChasis: string | null;
  monto: number | null;
  /** Fase D (2026-09-28): lo que el documento dice de sí mismo. La factura la emite la tienda **al cliente**. */
  tipoComprobante: string | null;
  rucEmisor: string | null;
  razonSocialEmisor: string | null;
  serie: string | null;
  numero: string | null;
  fechaEmision: string | null;
  baseImponible: number | null;
  igv: number | null;
  posibleProblemaCalidad: boolean;
  detalleProblemaCalidad: string | null;
}

export const ESTADO_FORMALIZACION_LABEL: Record<EstadoFormalizacion, string> = {
  GENERADO: 'Generado',
  PENDIENTE_DOCUMENTOS: 'Pendiente de documentos',
  PENDIENTE_FIRMA: 'Pendiente de firma',
  FIRMADO: 'Firmado',
  CANCELADO: 'Cancelado'
};

export const TIPO_DOCUMENTO_LABEL: Record<TipoDocumentoContrato, string> = {
  BOUCHER: 'Boucher de pago inicial',
  FACTURA: 'Factura o boleta de la moto',
  EVIDENCIA_FIRMA: 'Evidencia de firma',
  TIVE: 'TIVE',
  SOAT: 'SOAT',
  PLACA: 'Placa de rodaje',
  ACTA_ENTREGA: 'Acta de entrega'
};

export const ESTADO_DOCUMENTO_LABEL: Record<EstadoDocumento, string> = {
  PENDIENTE: 'Pendiente de revisión',
  VALIDADO: 'Validado',
  RECHAZADO: 'Rechazado'
};
