import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SolicitudDocumentosService } from '../../../../core/documentos/solicitud-documentos.service';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, catchError, debounceTime, distinctUntilChanged, filter, forkJoin, map, of, switchMap, tap, throwError } from 'rxjs';

import { GeocodificadorService } from '../../../../core/geo/geocodificador.service';

import { AlertComponent } from '../../../../shared/ui/alert/alert.component';
import { BadgeComponent } from '../../../../shared/ui/badge/badge.component';
import { ButtonComponent } from '../../../../shared/ui/button/button.component';
import { WizardStepperComponent } from '../../../../shared/ui/wizard-stepper/wizard-stepper.component';
import { CardComponent } from '../../../../shared/ui/card/card.component';
import {
  DocumentoIdentidadExtraido,
  DocumentoIdentidadUploadComponent
} from '../../../../shared/ui/documento-identidad-upload/documento-identidad-upload.component';
import { DocumentoUploadComponent } from '../../../../shared/ui/documento-upload/documento-upload.component';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { InputComponent } from '../../../../shared/ui/input/input.component';
import { DateInputComponent } from '../../../../shared/ui/date-input/date-input.component';
import { SelectComponent, SelectOption } from '../../../../shared/ui/select/select.component';
import { UbigeoSelectorComponent } from '../../../../shared/ui/ubigeo-selector/ubigeo-selector.component';
import { VerificacionEmailComponent } from '../../../../shared/ui/verificacion-email/verificacion-email.component';
import { ModalService } from '../../../../shared/ui/modal/modal.service';
import { PreCalificacionAlertDialogComponent } from '../../../../shared/ui/modal/pre-calificacion-alert-dialog.component';
import { AuthService } from '../../../../core/auth/auth.service';
import { InventarioApiService } from '../../../../core/inventario/inventario-api.service';
import { ModeloCatalogo, PedidoUnidadCreado } from '../../../../core/inventario/inventario.models';
import { PedirMotoDialogComponent, PedirMotoDialogData, PedirMotoResultado } from './pedir-moto-dialog.component';
import {
  SeleccionStockDialogData,
  SeleccionStockResult,
  SelectorStockDialogComponent
} from './selector-stock-dialog.component';
import { UBICACION_VACIA, UbicacionSeleccionada, ubicacionRequerida } from '../../../../core/ubigeo/ubigeo.models';
import { OriginacionApiService } from '../../../../core/originacion/originacion-api.service';
import { PreCalificacionApiService } from '../../../../core/riesgo/precalificacion-api.service';
import { ResultadoPreCalificacion } from '../../../../core/riesgo/precalificacion.models';
import {
  ActualizarDireccionRequest,
  ClienteResponse,
  ConsultaDniResponse,
  CrearClienteRequest,
  DOCUMENTOS_AVALISTA,
  DOCUMENTOS_TITULAR,
  DocumentoSolicitudResponse,
  ESTADO_CIVIL_LABEL,
  EstadoCivil,
  ExpedienteSolicitudResponse,
  AntecedentesDeCliente,
  HistorialSolicitudCliente,
  NACIONALIDAD_LABEL,
  Nacionalidad,
  PedidoUnidadDeSolicitudResponse,
  ReferenciaResponse,
  SolicitudCreditoResponse,
  TipoDocumentoIdentidad,
  TipoDocumentoSolicitud,
  VehiculoSolicitudResponse
} from '../../../../core/originacion/originacion.models';

type Paso =
  | 'titular'
  | 'documentos-titular'
  | 'avalista'
  | 'documentos-avalista'
  | 'vehiculo'
  | 'referencias'
  | 'revision'
  | 'completado';

/** Campos de dirección que comparten los dos formularios de persona (titular y aval). */
interface ValorDireccion {
  ubicacion: UbicacionSeleccionada;
  direccion: string;
  referencia: string;
  direccionSugerida: string;
  latitud: number | null;
  longitud: number | null;
  fechaNacimiento: string;
  nacionalidad: Nacionalidad;
  estadoCivil: EstadoCivil | null;
}

/** Identidad que hace falta para crear el cliente (titular y aval llevan correo desde DEC-229). */
interface ValorIdentidad {
  tipoDocumento: TipoDocumentoIdentidad;
  numeroDocumento: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  telefono: string;
  email?: string;
}

const PASOS: { id: Paso; etiqueta: string; icono: string }[] = [
  { id: 'titular', etiqueta: 'Titular', icono: 'person' },
  { id: 'documentos-titular', etiqueta: 'Docs. titular', icono: 'upload_file' },
  { id: 'avalista', etiqueta: 'Aval', icono: 'shield_person' },
  { id: 'documentos-avalista', etiqueta: 'Docs. aval', icono: 'upload_file' },
  { id: 'vehiculo', etiqueta: 'Moto', icono: 'two_wheeler' },
  { id: 'referencias', etiqueta: 'Referencias', icono: 'contacts' },
  { id: 'revision', etiqueta: 'Revisión', icono: 'fact_check' }
];

/** Referencias que pide el evaluador: 2 como mínimo, 3 como máximo (decisión del usuario, 2026-10-12). */
const MINIMO_REFERENCIAS = 2;

const TIPOS_DOCUMENTO: SelectOption<TipoDocumentoIdentidad>[] = [
  { label: 'DNI', value: 'DNI' },
  { label: 'Carné de extranjería', value: 'CARNET_EXTRANJERIA' }
];

/** Mismas opciones/monto que la calculadora (`calculadora.component.ts`) — mismo criterio de duplicado a propósito, sin endpoint de solo lectura para /partner que exponga el monto real. */
const SOAT_OPTIONS: SelectOption<boolean>[] = [
  { label: 'Sí, incluir SOAT (S/ 750)', value: true },
  { label: 'No, el cliente ya lo tiene', value: false }
];

const NACIONALIDAD_OPTIONS: SelectOption<Nacionalidad>[] = Object.entries(NACIONALIDAD_LABEL).map(([value, label]) => ({
  value: value as Nacionalidad,
  label
}));

const ESTADO_CIVIL_OPTIONS: SelectOption<EstadoCivil>[] = Object.entries(ESTADO_CIVIL_LABEL).map(([value, label]) => ({
  value: value as EstadoCivil,
  label
}));

const RELACIONES: SelectOption<string>[] = [
  { label: 'Padre / Madre', value: 'Padre/Madre' },
  { label: 'Cónyuge', value: 'Cónyuge' },
  { label: 'Hermano(a)', value: 'Hermano(a)' },
  { label: 'Hijo(a)', value: 'Hijo(a)' },
  { label: 'Amigo(a)', value: 'Amigo(a)' },
  { label: 'Compañero(a) de trabajo', value: 'Compañero(a) de trabajo' },
  { label: 'Vecino(a)', value: 'Vecino(a)' },
  { label: 'Otro', value: 'Otro' }
];

/** Formatos que acepta motoya-api (ver `Cliente.java`). El teléfono es laxo a propósito: hay números extranjeros. */
const DNI = /^\d{8}$/;
const CARNET = /^[A-Za-z0-9]{6,15}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEFONO = /^\+?[\d ]{9,15}$/;

const ETIQUETAS: Record<string, string> = {
  tipoDocumento: 'Tipo de documento',
  numeroDocumento: 'Número de documento',
  nombres: 'Nombres',
  apellidoPaterno: 'Apellido paterno',
  apellidoMaterno: 'Apellido materno',
  apellidos: 'Apellidos',
  telefono: 'Teléfono',
  email: 'Correo',
  fechaNacimiento: 'Fecha de nacimiento',
  ubicacion: 'Departamento, provincia y distrito',
  direccion: 'Dirección',
  relacion: 'Relación',
  marca: 'Marca',
  modelo: 'Modelo',
  anio: 'Año',
  precioVehiculo: 'Precio de la moto',
  incluyeSoat: 'SOAT'
};

/**
 * Wizard de originación (BC-01). Progresivo, no un formulario gigante que se
 * envía al final: cada paso llama al backend real apenas se completa (mismo
 * criterio que el propio modelo de datos — avalista/vehículo/referencias son
 * sub-recursos de una Solicitud que ya existe, no campos sueltos que se
 * junten recién al final).
 *
 * Alcance deliberado de este turno: canal siempre TIENDA_ALIADA (el vendedor
 * que usa este wizard siempre opera desde una sesión de tienda; tiendaId lo
 * resuelve el backend desde la sesión, nunca este componente — ver
 * SolicitudCreditoController.crear()). El paso final no dispara evaluación
 * real — BC-02 no tiene backend — solo confirma que la solicitud quedó
 * registrada.
 *
 * Fecha de nacimiento / nacionalidad (2026-07-20): json.pe (DNI/CEE) no las
 * provee, se capturan a mano. La edad se muestra en vivo en cuanto se elige
 * la fecha (edadDe(...)) para que el vendedor nunca tenga que restar años.
 *
 * Aval: por regulación pasó a ser siempre obligatorio (ya no se puede omitir
 * el paso) — titular y aval capturan la misma dirección de vivienda. El GPS
 * ya no se marca acá: llega con la verificación de domicilio por enlace (DEC-030).
 *
 * Antifraude/continuidad: al resolver el titular se consulta su historial
 * (incluye solicitudes migradas de Firestore); al agregar el aval se
 * consulta si hay relación circular titular↔aval (A tuvo a B de aval, B
 * ahora pide crédito con A de aval). Ambas consultas son informativas — se
 * muestran como aviso, nunca bloquean el wizard, la decisión es del
 * ejecutivo.
 *
 * Documentos KYC (2026-07-20): paso dedicado tras titular y tras aval —
 * portado del formulario legacy (DNI frente/reverso, licencia, selfie,
 * certificado laboral, recibo de servicio, fachada, 2 slots "otros"; SELFIE
 * no aplica al aval). Subida directa a GCS vía signed URL, mismo patrón que
 * los documentos de contrato (BC-03). Opcional, no bloquea el avance del
 * wizard — el vendedor puede completarlos después si no los tiene a mano.
 *
 * OCR de identidad (2026-07-20): al tope de los pasos 'titular'/'avalista'
 * hay un widget que sube la foto del DNI/carné ANTES de crear el cliente
 * (staging, sin solicitudId) y la manda a Document AI para prellenar
 * numeroDocumento/fechaNacimiento/nacionalidad — el patch de numeroDocumento
 * dispara solo el lookup de json.pe ya existente (mismo valueChanges de
 * siempre). Es puro best-effort: campos no reconocidos quedan en null, el
 * formulario sigue 100% editable. La foto ya subida se registra sola como
 * DNI_FRENTE en cuanto se crea la solicitud (ver registrarFotoIdentidad*Titular/
 * Avalista), así el vendedor no la vuelve a subir en el paso de documentos.
 *
 * Modo "continuar" (2026-08-04): si la ruta trae un :id (ver
 * ejecutivo/solicitud/:id/continuar), este mismo wizard precarga el
 * expediente existente en vez de arrancar en 'titular' — antes la única
 * pantalla para retomar una solicitud INCOMPLETA era SolicitudDetailComponent,
 * que no tiene formularios para agregar lo que falta (vehículo/referencias/
 * documentos si el vendedor abandonó antes de llegar ahí), dejando la
 * solicitud sin forma real de completarse. cargarExpediente() reutiliza la
 * misma rama "ya existe, actualizar en vez de crear" que cada continuar*()
 * ya tenía para cuando el vendedor retrocedía un paso dentro de la misma
 * corrida — no fue necesario tocar esos métodos.
 */
@Component({
  selector: 'mt-solicitud-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    CardComponent,
    DocumentoIdentidadUploadComponent,
    DocumentoUploadComponent,
    IconComponent,
    InputComponent,
    DateInputComponent,
    SelectComponent,
    UbigeoSelectorComponent,
    VerificacionEmailComponent,
    WizardStepperComponent
  ],
  templateUrl: './solicitud.component.html',
  styleUrl: './solicitud.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SolicitudComponent {
  private readonly fb = inject(FormBuilder);
  private readonly geocodificador = inject(GeocodificadorService);
  private readonly api = inject(OriginacionApiService);
  private readonly documentosSolicitud = inject(SolicitudDocumentosService);
  private readonly route = inject(ActivatedRoute);
  private readonly preCalificacionApi = inject(PreCalificacionApiService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly modalService = inject(ModalService);
  private readonly authService = inject(AuthService);
  private readonly inventarioApi = inject(InventarioApiService);

  protected readonly pasos = PASOS;
  protected readonly tiposDocumento = TIPOS_DOCUMENTO;

  /** Paso en el que se pulsó «Continuar» con campos sin completar o mal escritos; muestra el resumen junto al botón. */
  protected readonly intentoFallido = signal<Paso | null>(null);
  protected readonly relaciones = RELACIONES;
  protected readonly nacionalidades = NACIONALIDAD_OPTIONS;
  protected readonly estadosCiviles = ESTADO_CIVIL_OPTIONS;
  protected readonly soatOptions = SOAT_OPTIONS;
  protected readonly slotsDocumentosTitular = DOCUMENTOS_TITULAR;
  protected readonly slotsDocumentosAvalista = DOCUMENTOS_AVALISTA;

  protected readonly paso = signal<Paso>('titular');
  protected readonly pasoIndex = computed(() => this.pasos.findIndex((p) => p.id === this.paso()));

  protected readonly titular = signal<ClienteResponse | null>(null);
  protected readonly solicitud = signal<SolicitudCreditoResponse | null>(null);
  protected readonly avalista = signal<{ cliente: ClienteResponse; relacion: string } | null>(null);
  protected readonly vehiculo = signal<VehiculoSolicitudResponse | null>(null);
  protected readonly referencias = signal<ReferenciaResponse[]>([]);
  protected readonly documentosTitular = signal<DocumentoSolicitudResponse[]>([]);
  protected readonly documentosAvalista = signal<DocumentoSolicitudResponse[]>([]);

  // Foto del DNI/carné subida a staging por mt-documento-identidad-upload
  // ANTES de crear el cliente — se guarda acá para registrarla como
  // DNI_FRENTE en cuanto exista la solicitud (ver continuarTitular/Avalista).
  protected readonly fotoIdentidadTitularUrl = signal<string | null>(null);
  protected readonly fotoIdentidadAvalistaUrl = signal<string | null>(null);
  // Los archivos de esas fotos: se registran por Document Management al existir la solicitud (DEC-130, F4).
  private readonly fotoIdentidadTitularArchivo = signal<File | null>(null);
  private readonly fotoIdentidadAvalistaArchivo = signal<File | null>(null);

  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly mostrarFormReferencia = signal(true);

  // Modo "continuar" (retomar una solicitud INCOMPLETA existente) — ver
  // docblock de la clase. cargandoExpediente cubre solo la precarga inicial,
  // nunca el guardando normal de cada paso.
  protected readonly modoContinuar = signal(false);
  protected readonly cargandoExpediente = signal(false);

  // Feedback del lookup de DNI/CEE (json.pe) — antes fallaba en silencio
  // (catchError descartaba cualquier error) y no había ninguna señal de
  // carga, así que el vendedor no tenía forma de saber si estaba buscando,
  // si no encontró el documento, o si el servicio falló.
  protected readonly buscandoDniTitular = signal(false);
  protected readonly errorDniTitular = signal<string | undefined>(undefined);
  protected readonly buscandoDniAvalista = signal(false);
  protected readonly errorDniAvalista = signal<string | undefined>(undefined);

  // Antifraude/continuidad (BC-01) — solo informativo, nunca bloquean el
  // wizard: decide el ejecutivo. historialTitular se consulta al avanzar de
  // 'titular' (con el documento ya resuelto); relacionCircularDetectada al
  // avanzar de 'avalista' (con ambos clientes ya resueltos).
  protected readonly historialTitular = signal<HistorialSolicitudCliente[]>([]);
  protected readonly relacionCircularDetectada = signal(false);
  // 2026-12-18: aviso de duplicidad del aval (ya está en la base como titular y/o aval) -- informa, NO bloquea.
  protected readonly antecedentesAvalista = signal<AntecedentesDeCliente | null>(null);
  // Aval mutuo (A avala a B y B avala a A): el servidor lo rechaza; se detecta antes para no dejar al vendedor llenando el formulario.
  protected readonly avalMutuoAvalista = signal(false);

  // Pre-calificación temprana (2026-08-14) — a diferencia del historial/relación circular de arriba, ESTA sí
  // puede bloquear el avance (zona ROJO, ver zonaBloqueaAvance()): es "nuestro primer filtro" según el negocio,
  // no un simple aviso informativo. Se resetea cada vez que el titular cambia el número de documento, para nunca
  // quedar bloqueado por el resultado de un documento distinto al que está tipeado ahora.
  protected readonly preCalificacionTitular = signal<ResultadoPreCalificacion | null>(null);
  protected readonly evaluandoPreCalificacionTitular = signal(false);
  protected readonly zonaBloqueaAvanceTitular = computed(() => this.preCalificacionTitular()?.zona === 'ROJO');

  // Mismo patrón para el aval (2026-08-14) — misma zona ROJO bloquea, pero la salida es distinta: acá el vendedor
  // puede cambiar el número de documento del aval e intentar con otro, sin tocar nada del titular.
  protected readonly preCalificacionAvalista = signal<ResultadoPreCalificacion | null>(null);
  protected readonly evaluandoPreCalificacionAvalista = signal(false);
  protected readonly zonaBloqueaAvanceAvalista = computed(() => this.preCalificacionAvalista()?.zona === 'ROJO');

  // 2026-08-26: antes, si Equifax fallaba, el catchError descartaba el error silenciosamente (of(null)) y no
  // había NINGÚN aviso — el filtro de riesgo desaparecía sin que el vendedor lo notara. Ahora se muestra un
  // aviso discreto (no bloquea, solo informa) para que la falla de la integración nunca sea indistinguible de
  // "sin riesgo".
  protected readonly errorPreCalificacionTitular = signal<string | undefined>(undefined);
  protected readonly errorPreCalificacionAvalista = signal<string | undefined>(undefined);

  protected readonly formTitular = this.fb.nonNullable.group({
    tipoDocumento: ['DNI' as TipoDocumentoIdentidad, Validators.required],
    numeroDocumento: ['', Validators.required],
    nombres: ['', Validators.required],
    apellidoPaterno: ['', Validators.required],
    apellidoMaterno: ['', Validators.required],
    telefono: ['', Validators.pattern(TELEFONO)],
    // DEC-229: el correo es obligatorio (firma digital).
    email: ['', [Validators.required, Validators.pattern(EMAIL)]],
    // Ubicación (departamento/provincia/distrito del catálogo + su código) en un solo control: los tres selects
    // se habilitan en cascada y no se puede guardar un distrito que no pertenezca a su provincia (ver
    // UbigeoSelectorComponent). `direccion` es la dirección ESCRITA — la del recibo — y es la que imprime el
    // contrato; el picker de abajo solo aporta las coordenadas.
    ubicacion: [UBICACION_VACIA, ubicacionRequerida],
    direccion: ['', Validators.required],
    referencia: [''],
    direccionSugerida: [''],
    latitud: [null as number | null],
    longitud: [null as number | null],
    // Obligatoria (etapa 3, 2026-09-23): con la fecha nula la regla KO de edad mínima no se evalúa y un menor
    // podría pasar el filtro. El OCR la prellena; si no la lee, el vendedor la pide y la escribe acá.
    fechaNacimiento: ['', Validators.required],
    nacionalidad: ['PERU' as Nacionalidad],
    estadoCivil: [null as EstadoCivil | null]
  });

  protected readonly formAvalista = this.fb.nonNullable.group({
    tipoDocumento: ['DNI' as TipoDocumentoIdentidad, Validators.required],
    numeroDocumento: ['', Validators.required],
    nombres: ['', Validators.required],
    apellidoPaterno: ['', Validators.required],
    apellidoMaterno: ['', Validators.required],
    telefono: ['', Validators.pattern(TELEFONO)],
    // DEC-229: el correo del aval también es obligatorio (firma digital).
    email: ['', [Validators.required, Validators.pattern(EMAIL)]],
    ubicacion: [UBICACION_VACIA, ubicacionRequerida],
    direccion: ['', Validators.required],
    referencia: [''],
    direccionSugerida: [''],
    latitud: [null as number | null],
    longitud: [null as number | null],
    fechaNacimiento: ['', Validators.required],
    nacionalidad: ['PERU' as Nacionalidad],
    estadoCivil: [null as EstadoCivil | null],
    relacion: ['Padre/Madre', Validators.required]
  });

  // Puentea el FormControl reactivo a una signal — bajo OnPush, leer
  // formTitular.value.direccion directamente en el template no se refresca
  // en cada tecla porque el evento nace dentro de mt-input, no en esta vista.

  // Verificación de correo (2026-08-16, solo titular — ver docblock de la clase). Enforcement de frontend: si el
  // vendedor tecleó un correo, correoVerificado debe quedar true antes de poder continuar (ver continuarTitular()).
  protected readonly emailTitularTexto = toSignal(this.formTitular.controls.email.valueChanges, { initialValue: '' });
  protected readonly correoVerificado = signal(false);
  protected readonly correoTitularPendienteDeVerificar = computed(
    () => !!this.emailTitularTexto()?.trim() && !this.correoVerificado()
  );

  // Edad en vivo: se recalcula apenas el vendedor elige la fecha, sin esperar
  // el round-trip al backend (que también la calcula, para cuando se recarga
  // el expediente después).
  protected readonly fechaNacimientoTitularTexto = toSignal(this.formTitular.controls.fechaNacimiento.valueChanges, {
    initialValue: ''
  });
  protected readonly fechaNacimientoAvalistaTexto = toSignal(this.formAvalista.controls.fechaNacimiento.valueChanges, {
    initialValue: ''
  });
  protected readonly edadTitular = computed(() => this.edadDe(this.fechaNacimientoTitularTexto()));
  protected readonly edadAvalista = computed(() => this.edadDe(this.fechaNacimientoAvalistaTexto()));

  protected nacionalidadLabel(nacionalidad: Nacionalidad | null | undefined): string {
    return nacionalidad ? NACIONALIDAD_LABEL[nacionalidad] : '—';
  }

  protected estadoCivilLabel(estadoCivil: EstadoCivil | null | undefined): string {
    return estadoCivil ? ESTADO_CIVIL_LABEL[estadoCivil] : '—';
  }

  /**
   * `new Date(fechaIso)` interpreta "YYYY-MM-DD" (LocalDate, sin hora) como medianoche UTC -- en Perú
   * (UTC-5) eso corresponde al día anterior en hora local, así que `getDate()`/`getMonth()` podían leer
   * un día menos. Justo en el borde del cumpleaños eso hacía contar un año de más o de menos. Se extraen
   * año/mes/día directo del string, sin pasar por Date/UTC.
   */
  private edadDe(fechaIso: string): number | null {
    if (!fechaIso) return null;
    const [anioNac, mesNac, diaNac] = fechaIso.split('-').map(Number);
    if (!anioNac || !mesNac || !diaNac) return null;
    const hoy = new Date();
    let edad = hoy.getFullYear() - anioNac;
    const aunNoCumpleEsteAnio = hoy.getMonth() + 1 < mesNac || (hoy.getMonth() + 1 === mesNac && hoy.getDate() < diaNac);
    if (aunNoCumpleEsteAnio) edad--;
    return edad;
  }

  protected readonly formVehiculo = this.fb.nonNullable.group({
    marca: ['', Validators.required],
    modelo: ['', Validators.required],
    anio: [new Date().getFullYear(), [Validators.required, Validators.min(1990)]],
    color: [''],
    placa: [''],
    numeroMotor: [''],
    numeroChasis: [''],
    precioVehiculo: [0, [Validators.required, Validators.min(1)]],
    inicialIngresada: this.fb.control<number | null>(null),
    numeroPeriodos: this.fb.control<number | null>(null),
    incluyeSoat: [false, Validators.required]
  });

  /**
   * Venta interna (red-comercial-y-rentabilidad.md §10.1, DEC-060): solo el vendedor libre trabaja
   * con el stock/catálogo de Motoya — un ejecutivo de tienda aliada trae su propio stock y no ve
   * esto (DEC-049/DEC-060). Elegir una unidad precompleta el formulario de arriba (marca, modelo,
   * año, VIN) y **al guardar el vehículo esa unidad queda reservada 48 h** (DEC-061): los campos
   * siguen editables a propósito — cambiar el VIN libera la reserva anterior y toma la nueva. Si la
   * reserva no se puede aplicar, queda la incidencia y el vendedor la ve en la solicitud (DEC-073).
   */
  protected readonly esVentaInterna = computed(() => this.authService.rol() === 'VENDEDOR_LIBRE');
  /**
   * Moto «por pedir» (DEC-152): el modelo que el cliente quiere no está en el stock. `pedidoPorPedir` es la intención (se pide al guardar el paso,
   * así un diálogo descartado no deja pedidos sueltos) y `pedidoVinculado` el pedido ya registrado con esta solicitud.
   */
  protected readonly pedidoPorPedir = signal<PedirMotoResultado | null>(null);
  protected readonly pedidoVinculado = signal<PedidoUnidadDeSolicitudResponse | null>(null);
  /** Creado en operaciones pero sin vincular todavía: un reintento no vuelve a crearlo (no hay dos pedidos vivos por solicitud). */
  private pedidoCreado: PedidoUnidadCreado | null = null;
  protected readonly modelosCatalogo = signal<ModeloCatalogo[]>([]);
  protected readonly modeloCatalogoId = signal<string | null>(null);
  protected readonly vinElegidoDelCatalogo = signal<string | null>(null);
  /** El modelo de la moto elegida, para el resumen de la selección. */
  protected readonly modeloElegido = computed(() => {
    const elegido = this.modeloCatalogoId();
    return elegido ? (this.modelosCatalogo().find((m) => m.id === elegido) ?? null) : null;
  });
  /** `esVentaInterna()` depende de un claim de Firebase que resuelve async — un `if` en el
   * constructor podría leerlo antes de que exista. El `effect()` de abajo reintenta solo hasta
   * que se resuelva a `true` una vez (este flag evita pedir el catálogo dos veces). */
  private catalogoInternoPedido = false;

  /** Un fallo del catálogo no puede verse igual que «no hay motos» (auditoría 2026-09-26): el
   * vendedor libre concluiría que la función no existe, teclearía la moto a mano y se perdería la
   * reserva sin que nadie se entere. */
  protected readonly errorCatalogoModelos = signal(false);

  protected cargarCatalogoInterno(): void {
    this.catalogoInternoPedido = true;
    this.errorCatalogoModelos.set(false);
    this.inventarioApi.listarModelos().subscribe({
      next: (modelos) => this.modelosCatalogo.set(modelos.filter((m) => m.activo)),
      error: () => {
        this.modelosCatalogo.set([]);
        this.errorCatalogoModelos.set(true);
      }
    });
  }

  /**
   * DEC-075: la elección de la moto pasa por el selector de stock — todas las unidades del modelo con
   * su estado real (libre / en camino / reservada con su vencimiento). Antes eran chips de solo las
   * `DISPONIBLE`: una moto reservada simplemente no aparecía y no había forma de saber si la moto
   * estaba en el salón o todavía venía del importador.
   */
  protected abrirSelectorStock(): void {
    this.modalService
      .open<SelectorStockDialogComponent, SeleccionStockResult | null, SeleccionStockDialogData>(
        SelectorStockDialogComponent,
        { data: { modeloId: this.modeloCatalogoId() } }
      )
      .closed.subscribe((resultado) => {
        if (resultado) {
          this.aplicarSeleccionDeStock(resultado);
        }
      });
  }

  /** La moto elegida precompleta el formulario; los campos siguen editables, pero la reserva (al
   * guardar, DEC-061) es de ESTE VIN. */
  private aplicarSeleccionDeStock({ unidad, modelo }: SeleccionStockResult): void {
    this.modeloCatalogoId.set(modelo.id);
    this.pedidoPorPedir.set(null);
    this.vinElegidoDelCatalogo.set(unidad.vin);
    this.formVehiculo.patchValue({
      marca: modelo.marca,
      modelo: modelo.modelo,
      anio: unidad.anioModelo ?? this.formVehiculo.controls.anio.value,
      numeroChasis: unidad.vin
    });
  }

  protected abrirPedirMoto(): void {
    this.modalService
      .open<PedirMotoDialogComponent, PedirMotoResultado | null, PedirMotoDialogData>(PedirMotoDialogComponent, {
        data: { modelos: this.modelosCatalogo(), modeloId: this.modeloCatalogoId() }
      })
      .closed.subscribe((pedido) => {
        if (!pedido) return;
        const modelo = this.modelosCatalogo().find((m) => m.id === pedido.modeloId);
        if (!modelo) return;
        this.pedidoPorPedir.set(pedido);
        // Sin unidad: no hay VIN ni reserva. Marca, modelo y color salen del pedido; el precio, del catálogo si el vendedor aún no puso uno.
        this.modeloCatalogoId.set(modelo.id);
        this.vinElegidoDelCatalogo.set(null);
        this.formVehiculo.patchValue({
          marca: modelo.marca,
          modelo: modelo.modelo,
          color: pedido.color,
          numeroChasis: '',
          ...(this.formVehiculo.controls.precioVehiculo.value > 0 || !(modelo.precioCatalogo > 0) ? {} : { precioVehiculo: modelo.precioCatalogo })
        });
      });
  }

  protected quitarPedidoPorPedir(): void {
    this.pedidoPorPedir.set(null);
  }

  /** Nombre del modelo de la moto por pedir, para el resumen. */
  protected nombreModeloPorPedir(modeloId: string): string {
    const m = this.modelosCatalogo().find((x) => x.id === modeloId);
    return m ? `${m.marca} ${m.modelo}` : 'Modelo pedido';
  }

  protected codigoDePedido(numero: number): string {
    return `PU-${String(numero).padStart(4, '0')}`;
  }

  /**
   * Crea el pedido en operaciones y lo vincula a la solicitud (motoya-api). Si algo falla, el vehículo ya quedó guardado: el reintento solo repite
   * lo que falta (un pedido ya creado no se vuelve a crear).
   */
  private registrarPedidoPorPedir(solicitud: SolicitudCreditoResponse, intencion: PedirMotoResultado, avanzar: () => void): void {
    const titular = this.titular();
    const crear$ = this.pedidoCreado
      ? of(this.pedidoCreado)
      : this.inventarioApi.crearPedidoUnidad({
          modeloId: intencion.modeloId,
          color: intencion.color,
          solicitudId: solicitud.id,
          solicitudCodigo: solicitud.codigoSolicitud,
          clienteNombre: titular ? `${titular.nombres} ${titular.apellidoPaterno}`.trim() : '',
          vendedorNombre: this.authService.displayName(),
          nota: intencion.nota
        });
    crear$
      .pipe(
        tap((pedido) => (this.pedidoCreado = pedido)),
        switchMap((pedido) =>
          this.api.vincularPedidoUnidad(solicitud.id, {
            pedidoUnidadId: pedido.id,
            numeroPedido: pedido.numero,
            modeloId: pedido.modeloId,
            color: pedido.color
          })
        )
      )
      .subscribe({
        next: (vinculo) => {
          this.pedidoVinculado.set(vinculo);
          this.pedidoPorPedir.set(null);
          this.pedidoCreado = null;
          avanzar();
        },
        error: (err: HttpErrorResponse) => this.manejarError(err)
      });
  }

  protected quitarSeleccionCatalogo(): void {
    this.vinElegidoDelCatalogo.set(null);
    this.modeloCatalogoId.set(null);
  }

  protected readonly formReferencia = this.fb.nonNullable.group({
    nombres: ['', Validators.required],
    apellidos: ['', Validators.required],
    telefono: ['', [Validators.required, Validators.pattern(TELEFONO)]],
    relacion: ['Amigo(a)', Validators.required]
  });

  /** Mínimo 2, máximo 3 — Riesgo (BC-02) necesita poder verificar al menos 2 antes de aprobar, ver expediente-detail (admin-v2). */
  protected readonly puedeAgregarReferencia = computed(() => this.referencias().length < 3);
  protected readonly puedeContinuarReferencias = computed(() => this.referencias().length >= 2);

  constructor() {
    this.validarSegunTipoDocumento(this.formTitular);
    this.validarSegunTipoDocumento(this.formAvalista);
    this.ubicarDomicilio(this.formTitular);
    this.ubicarDomicilio(this.formAvalista);
    this.configurarDocumentoTitular();
    this.configurarDocumentoAvalista();

    effect(() => {
      if (this.esVentaInterna() && !this.catalogoInternoPedido) {
        this.cargarCatalogoInterno();
      }
    });

    const idExistente = this.route.snapshot.paramMap.get('id');
    if (idExistente) {
      this.modoContinuar.set(true);
      this.cargarExpediente(idExistente);
    }
  }

  /**
   * Pone las coordenadas del domicilio según lo escrito. Una ubicación ya guardada se respeta mientras nadie edite la dirección; si se edita y
   * no se encuentra, queda vacía para no comparar la foto contra un punto de otra dirección.
   */
  private ubicarDomicilio(form: typeof this.formTitular | typeof this.formAvalista): void {
    (form as typeof this.formTitular).valueChanges
      .pipe(
        map(() => {
          const { direccion, ubicacion } = (form as typeof this.formTitular).getRawValue();
          return direccion.trim().length > 5 ? [direccion.trim(), ubicacion.distrito, ubicacion.provincia].filter(Boolean).join(', ') : '';
        }),
        debounceTime(700),
        distinctUntilChanged(),
        filter((consulta) => !!consulta && (form.controls.direccion.dirty || form.controls.latitud.value == null)),
        switchMap((consulta) => this.geocodificador.buscar(consulta)),
        takeUntilDestroyed()
      )
      .subscribe((punto) =>
        (form as typeof this.formTitular).patchValue({ latitud: punto?.latitud ?? null, longitud: punto?.longitud ?? null })
      );
  }

  /** Precarga titular/aval/vehículo/referencias/documentos de una solicitud INCOMPLETA existente y posiciona el wizard en el primer paso que falta. */
  private cargarExpediente(solicitudId: string): void {
    this.cargandoExpediente.set(true);
    this.error.set(null);

    forkJoin({
      expediente: this.api.obtenerExpediente(solicitudId),
      documentos: this.api.listarDocumentos(solicitudId)
    }).subscribe({
      next: ({ expediente, documentos }) => {
        this.aplicarExpediente(expediente, documentos);
        this.cargandoExpediente.set(false);
      },
      error: () => {
        this.cargandoExpediente.set(false);
        this.error.set('No se pudo cargar la solicitud. Intenta de nuevo.');
      }
    });
  }

  /** Ubicación guardada de un cliente tal como la consume el selector (con código de catálogo o sin él). */
  private ubicacionDe(cliente: ClienteResponse): UbicacionSeleccionada {
    return {
      ubigeoDistrito: cliente.ubigeoDistrito ?? null,
      departamento: cliente.departamento ?? '',
      provincia: cliente.provincia ?? '',
      distrito: cliente.distrito ?? ''
    };
  }

  /**
   * Dirección para el backend a partir del formulario. Los tres nombres salen del catálogo (los eligió la cascada);
   * aun así el backend no confía en ellos: recibe el código del distrito y vuelve a resolver los nombres.
   */
  private direccionDeFormulario(datos: ValorDireccion): ActualizarDireccionRequest {
    return {
      departamento: datos.ubicacion?.departamento ?? '',
      provincia: datos.ubicacion?.provincia ?? '',
      distrito: datos.ubicacion?.distrito ?? '',
      ubigeoDistrito: datos.ubicacion?.ubigeoDistrito ?? null,
      direccion: datos.direccion,
      referencia: datos.referencia || null,
      direccionSugerida: datos.direccionSugerida,
      latitud: datos.latitud,
      longitud: datos.longitud,
      fechaNacimiento: datos.fechaNacimiento || null,
      nacionalidad: datos.nacionalidad,
      estadoCivil: datos.estadoCivil
    };
  }

  /** Cuerpo de POST /clientes (identidad + dirección) a partir del formulario. */
  private clienteDeFormulario(datos: ValorDireccion & ValorIdentidad): CrearClienteRequest {
    return {
      tipoDocumento: datos.tipoDocumento,
      numeroDocumento: datos.numeroDocumento,
      nombres: datos.nombres,
      apellidoPaterno: datos.apellidoPaterno,
      apellidoMaterno: datos.apellidoMaterno,
      telefono: datos.telefono,
      email: datos.email,
      ...this.direccionDeFormulario(datos)
    };
  }

  private aplicarExpediente(expediente: ExpedienteSolicitudResponse, documentos: DocumentoSolicitudResponse[]): void {
    const { solicitud, titular, avalista, avalistaRelacion, vehiculo, referencias } = expediente;

    this.solicitud.set(solicitud);
    this.titular.set(titular);
    this.formTitular.patchValue({
      tipoDocumento: titular.tipoDocumento,
      numeroDocumento: titular.numeroDocumento,
      nombres: titular.nombres,
      apellidoPaterno: titular.apellidoPaterno,
      apellidoMaterno: titular.apellidoMaterno,
      telefono: titular.telefono ?? '',
      email: titular.email ?? '',
      ubicacion: this.ubicacionDe(titular),
      direccion: titular.direccion ?? '',
      referencia: titular.referencia ?? '',
      direccionSugerida: titular.direccionSugerida ?? '',
      latitud: titular.latitud,
      longitud: titular.longitud,
      fechaNacimiento: titular.fechaNacimiento ?? '',
      nacionalidad: titular.nacionalidad ?? 'PERU',
      estadoCivil: titular.estadoCivil
    });

    this.documentosTitular.set(documentos.filter((d) => d.rol === 'TITULAR'));
    this.documentosAvalista.set(documentos.filter((d) => d.rol === 'AVALISTA'));
    this.cargarHistorialTitular(titular.tipoDocumento, titular.numeroDocumento);

    if (avalista) {
      this.avalista.set({ cliente: avalista, relacion: avalistaRelacion ?? '' });
      this.formAvalista.patchValue({
        tipoDocumento: avalista.tipoDocumento,
        numeroDocumento: avalista.numeroDocumento,
        nombres: avalista.nombres,
        apellidoPaterno: avalista.apellidoPaterno,
        apellidoMaterno: avalista.apellidoMaterno,
        telefono: avalista.telefono ?? '',
        email: avalista.email ?? '',
        ubicacion: this.ubicacionDe(avalista),
        direccion: avalista.direccion ?? '',
        referencia: avalista.referencia ?? '',
        direccionSugerida: avalista.direccionSugerida ?? '',
        latitud: avalista.latitud,
        longitud: avalista.longitud,
        fechaNacimiento: avalista.fechaNacimiento ?? '',
        nacionalidad: avalista.nacionalidad ?? 'PERU',
        estadoCivil: avalista.estadoCivil,
        relacion: avalistaRelacion ?? 'Padre/Madre'
      });
      this.verificarRelacionCircularAvalista(avalista.id);
    }

    if (vehiculo) {
      this.vehiculo.set(vehiculo);
      this.api.consultarPedidoUnidad(solicitud.id).subscribe({ next: (v) => this.pedidoVinculado.set(v ?? null), error: () => this.pedidoVinculado.set(null) });
      this.formVehiculo.patchValue({
        marca: vehiculo.marca,
        modelo: vehiculo.modelo,
        anio: vehiculo.anio,
        color: vehiculo.color ?? '',
        placa: vehiculo.placa ?? '',
        numeroMotor: vehiculo.numeroMotor ?? '',
        numeroChasis: vehiculo.numeroChasis ?? '',
        precioVehiculo: vehiculo.precioVehiculo,
        inicialIngresada: vehiculo.inicialIngresada ?? null,
        numeroPeriodos: vehiculo.numeroPeriodos ?? null,
        incluyeSoat: vehiculo.incluyeSoat
      });
    }

    this.referencias.set(referencias);
    this.mostrarFormReferencia.set(referencias.length < 3);

    this.paso.set(this.primerPasoIncompleto(avalista !== null, vehiculo !== null, referencias.length));
  }

  private primerPasoIncompleto(tieneAvalista: boolean, tieneVehiculo: boolean, cantidadReferencias: number): Paso {
    // Documentos-titular/documentos-avalista nunca bloquean el avance (ver
    // continuarDocumentos*() más abajo) — mismo criterio acá, no se
    // consideran para decidir dónde retomar.
    if (!tieneAvalista) return 'avalista';
    if (!tieneVehiculo) return 'vehiculo';
    if (cantidadReferencias < 2) return 'referencias';
    return 'revision';
  }

  /**
   * Autocompleta nombres/apellidos vía json.pe (DNI o CEE) al escribir el número de documento — evita errores
   * de tipeo. Nunca bloquea: si json.pe no responde o no encuentra el documento, el ejecutivo sigue pudiendo
   * tipear todo a mano.
   *
   * <p>2026-08-26: antes, lookup y pre-calificación Equifax corrían en pipes independientes sobre el mismo
   * `valueChanges`, cada uno leyendo `tipoDocumento.value` por su cuenta — si el vendedor tipeaba el número sin
   * cambiar el selector (que por defecto queda en 'DNI'), ambos fallaban igual, y la pre-calificación le
   * mandaba a Equifax el código de documento equivocado (ver `codigoDocumentoEquifax()`). Ahora un solo pipe:
   * auto-detecta el tipo por formato, busca con fallback al otro tipo si el elegido falla, y SOLO DESPUÉS de
   * resolver el tipo real dispara la pre-calificación con ese tipo — nunca con el que estaba antes de tipear.
   */
  private configurarDocumentoTitular(): void {
    this.formTitular.controls.numeroDocumento.valueChanges
      .pipe(
        debounceTime(500),
        distinctUntilChanged(),
        filter((numero) => numero.trim().length >= 8),
        tap((numero) => {
          this.buscandoDniTitular.set(true);
          this.errorDniTitular.set(undefined);
          this.preCalificacionTitular.set(null);
          this.errorPreCalificacionTitular.set(undefined);
          this.evaluandoPreCalificacionTitular.set(true);
          this.autoDetectarTipoDocumento(this.formTitular.controls.tipoDocumento, numero);
        }),
        switchMap((numero) =>
          this.buscarDocumentoConFallback(numero, this.formTitular.controls.tipoDocumento.value).pipe(map((r) => ({ numero, r })))
        )
      )
      .subscribe(({ numero, r }) => {
        this.buscandoDniTitular.set(false);
        if ('error' in r) {
          this.errorDniTitular.set(r.error);
        } else {
          this.formTitular.patchValue({
            tipoDocumento: r.tipo,
            nombres: r.datos.nombres,
            apellidoPaterno: r.datos.apellidoPaterno,
            apellidoMaterno: r.datos.apellidoMaterno
          });
        }
        this.evaluarPreCalificacionTitular(numero);
      });
  }

  /**
   * Pre-calificación temprana (2026-08-14) — consulta Equifax y evalúa el semáforo ANTES de que el ejecutivo
   * invierta tiempo en KYC completo (7+ documentos, avalista, referencias). Solo aplica al titular — el
   * avalista no financia el vehículo, no tiene sentido pre-calificarlo con el mismo criterio (ver REGLAS_AVAL
   * en el motor de riesgo real, que ya excluye capacidad de pago para el aval). Corre con el tipo de documento
   * ya resuelto por configurarDocumentoTitular() (auto-detección + fallback), nunca con el valor previo del
   * selector.
   *
   * <p>2026-08-26: si Equifax falla, ya no queda en silencio total (antes: catchError -> null, sin ningún
   * aviso, como si el cliente no tuviera riesgo) — se muestra un aviso discreto y NO bloquea, para que el
   * ejecutivo sepa que el filtro no corrió esta vez.
   */
  private evaluarPreCalificacionTitular(numero: string): void {
    this.preCalificacionApi
      .evaluar(this.codigoDocumentoEquifax(this.formTitular.controls.tipoDocumento.value), numero, 'TITULAR')
      .pipe(catchError(() => of('error' as const)))
      .subscribe((resultado) => {
        this.evaluandoPreCalificacionTitular.set(false);
        if (resultado === 'error') {
          this.errorPreCalificacionTitular.set('No se pudo verificar con Equifax. Continúa bajo tu criterio y vuelve a intentarlo más tarde.');
          return;
        }
        this.preCalificacionTitular.set(resultado);
        // Antes solo se avisaba AMARILLO/ROJO -- en VERDE el vendedor llenaba todo el formulario a ciegas, sin
        // saber si el titular había pasado el filtro (pedido 2026-08-22). Ahora se avisan las 3 zonas.
        this.mostrarAvisoPreCalificacion(resultado);
      });
  }

  /** Contraparte de configurarDocumentoTitular() para el aval — mismo patrón, mismo modal, mismo bloqueo en rojo. */
  private configurarDocumentoAvalista(): void {
    this.formAvalista.controls.numeroDocumento.valueChanges
      .pipe(
        debounceTime(500),
        distinctUntilChanged(),
        filter((numero) => numero.trim().length >= 8),
        tap((numero) => {
          this.buscandoDniAvalista.set(true);
          this.errorDniAvalista.set(undefined);
          this.preCalificacionAvalista.set(null);
          this.antecedentesAvalista.set(null);
          this.avalMutuoAvalista.set(false);
          this.errorPreCalificacionAvalista.set(undefined);
          this.evaluandoPreCalificacionAvalista.set(true);
          this.autoDetectarTipoDocumento(this.formAvalista.controls.tipoDocumento, numero);
        }),
        switchMap((numero) =>
          this.buscarDocumentoConFallback(numero, this.formAvalista.controls.tipoDocumento.value).pipe(map((r) => ({ numero, r })))
        )
      )
      .subscribe(({ numero, r }) => {
        this.buscandoDniAvalista.set(false);
        if ('error' in r) {
          this.errorDniAvalista.set(r.error);
        } else {
          this.formAvalista.patchValue({
            tipoDocumento: r.tipo,
            nombres: r.datos.nombres,
            apellidoPaterno: r.datos.apellidoPaterno,
            apellidoMaterno: r.datos.apellidoMaterno
          });
        }
        this.evaluarPreCalificacionAvalista(numero);
        this.cargarAntecedentesAvalista(numero);
      });
  }

  /** Aviso de duplicidad + aval mutuo. Un fallo de la consulta nunca bloquea (el servidor valida igual al guardar). */
  private cargarAntecedentesAvalista(numero: string): void {
    const tipo = this.formAvalista.controls.tipoDocumento.value;
    this.api.verificarAntecedentes(tipo, numero.trim()).pipe(catchError(() => of(null))).subscribe((antecedentes) => {
      if (this.formAvalista.controls.numeroDocumento.value.trim() !== numero.trim()) return; // ya cambió el documento
      this.antecedentesAvalista.set(antecedentes && antecedentes.existe ? antecedentes : null);
      const titular = this.titular();
      if (antecedentes?.clienteId && titular) {
        this.api.verificarRelacionCircular(titular.id, antecedentes.clienteId).pipe(catchError(() => of(false))).subscribe((mutuo) => this.avalMutuoAvalista.set(mutuo));
      }
    });
  }

  /** Contraparte de evaluarPreCalificacionTitular() para el aval. */
  private evaluarPreCalificacionAvalista(numero: string): void {
    this.preCalificacionApi
      .evaluar(this.codigoDocumentoEquifax(this.formAvalista.controls.tipoDocumento.value), numero, 'AVAL')
      .pipe(catchError(() => of('error' as const)))
      .subscribe((resultado) => {
        this.evaluandoPreCalificacionAvalista.set(false);
        if (resultado === 'error') {
          this.errorPreCalificacionAvalista.set('No se pudo verificar con Equifax. Continúa bajo tu criterio y vuelve a intentarlo más tarde.');
          return;
        }
        this.preCalificacionAvalista.set(resultado);
        this.mostrarAvisoPreCalificacion(resultado);
      });
  }

  /**
   * Auto-detección del tipo de documento por formato (2026-08-26) — el ejecutivo a veces tipea el número sin
   * cambiar antes el selector, que por defecto queda en 'DNI'. DNI peruano: exactamente 8 dígitos; cualquier
   * otro formato se asume carné de extranjería. Solo corrige mientras el selector sigue "pristine" (no lo tocó
   * a mano todavía) — si ya lo cambió explícitamente, se respeta su elección acá; buscarDocumentoConFallback()
   * sigue corrigiendo después, con evidencia real del lookup, incluso si ya está dirty.
   */
  private autoDetectarTipoDocumento(control: FormControl<TipoDocumentoIdentidad>, numero: string): void {
    if (control.dirty) return;
    const detectado: TipoDocumentoIdentidad = /^\d{8}$/.test(numero.trim()) ? 'DNI' : 'CARNET_EXTRANJERIA';
    if (control.value !== detectado) control.setValue(detectado);
  }

  /**
   * Busca el documento con el tipo elegido/detectado y, si falla, reintenta UNA vez con el otro tipo antes de
   * rendirse (2026-08-26) — ni el selector ni la auto-detección por formato son infalibles (hay carnés de
   * extranjería de 8 dígitos), así que un error con el tipo elegido no siempre significa "no existe", puede
   * significar "es del otro tipo". Si el reintento SÍ encuentra al cliente, el `tipo` devuelto ya es el
   * correcto — quien llama corrige el selector con él (el lookup exitoso pesa más que cualquier selección
   * anterior).
   */
  private buscarDocumentoConFallback(
    numero: string,
    tipoElegido: TipoDocumentoIdentidad
  ): Observable<{ tipo: TipoDocumentoIdentidad; datos: ConsultaDniResponse } | { error: string }> {
    const otroTipo: TipoDocumentoIdentidad = tipoElegido === 'DNI' ? 'CARNET_EXTRANJERIA' : 'DNI';
    const consultar = (tipo: TipoDocumentoIdentidad) => (tipo === 'DNI' ? this.api.consultarDni(numero) : this.api.consultarCee(numero));

    return consultar(tipoElegido).pipe(
      map((datos) => ({ tipo: tipoElegido, datos })),
      catchError((primerError: HttpErrorResponse) =>
        consultar(otroTipo).pipe(
          map((datos) => ({ tipo: otroTipo, datos })),
          catchError(() => of({ error: this.mensajeErrorLookup(primerError) }))
        )
      )
    );
  }

  /**
   * PreCalificacionApiService habla con Equifax, que usa su propio catálogo numérico de documento (1=DNI, 6=RUC,
   * 3=CE, 4=PAS — mismo que ya usa la pantalla "Consulta Crediticia" de admin-v2), distinto del catálogo de
   * originación (`TipoDocumentoIdentidad`, texto). El mapeo vive acá (no en el servicio) para no acoplar
   * `core/riesgo` al modelo de `core/originacion` — cada bounded context mantiene su propio vocabulario.
   */
  private codigoDocumentoEquifax(tipo: TipoDocumentoIdentidad): string {
    return tipo === 'CARNET_EXTRANJERIA' ? '3' : '1';
  }

  /**
   * ROJO: informativo, sin botón de continuar (el ejecutivo no puede avanzar — ver zonaBloqueaAvanceTitular()).
   * AMARILLO: si el ejecutivo elige "Continuar bajo riesgo", queda registrado en el backend (auditado) — nunca se
   * asume silenciosamente, es una decisión explícita del ejecutivo cada vez. VERDE (2026-08-22): antes no se
   * avisaba nada y el ejecutivo llenaba todo el formulario sin saber si el cliente había pasado el filtro —
   * ahora también se confirma explícitamente, mismo modal, sin decisión que tomar (solo "Entendido").
   */
  private mostrarAvisoPreCalificacion(resultado: ResultadoPreCalificacion): void {
    this.modalService
      .open(PreCalificacionAlertDialogComponent, {
        data: { zona: resultado.zona, mensaje: resultado.mensaje }
      })
      .closed.subscribe((continuar) => {
        if (resultado.zona === 'AMARILLO' && continuar === true) {
          this.preCalificacionApi.continuarBajoRiesgo(resultado.id).subscribe();
        }
      });
  }

  /** Nunca bloquea: el ejecutivo siempre puede tipear nombres/apellidos a mano. */
  private mensajeErrorLookup(err: HttpErrorResponse): string {
    if (err.status === 404) return 'No se encontró ese documento. Completa los datos manualmente.';
    if (err.status === 403) return 'Tu usuario no tiene permiso para consultar documentos. Completa los datos manualmente.';
    return 'No pudimos verificar el documento ahora. Completa los datos manualmente.';
  }

  /** Prellena solo los campos que el OCR sí reconoció — numeroDocumento dispara el lookup de json.pe ya existente (valueChanges). */
  protected onFotoIdentidadTitular({ datos, publicUrl, archivo }: DocumentoIdentidadExtraido): void {
    this.fotoIdentidadTitularUrl.set(publicUrl);
    this.fotoIdentidadTitularArchivo.set(archivo);
    this.formTitular.patchValue({
      // Primero: si el OCR detectó un tipo distinto al marcado (subida antes
      // de llegar al selector), corregirlo ANTES de numeroDocumento — el
      // lookup de json.pe lee tipoDocumento.value al momento de consultar.
      ...(datos.tipoDocumentoDetectado ? { tipoDocumento: datos.tipoDocumentoDetectado } : {}),
      ...(datos.numeroDocumento ? { numeroDocumento: datos.numeroDocumento } : {}),
      ...(datos.fechaNacimiento ? { fechaNacimiento: datos.fechaNacimiento } : {}),
      ...(datos.nacionalidad ? { nacionalidad: datos.nacionalidad } : {})
    });
  }

  protected onFotoIdentidadAvalista({ datos, publicUrl, archivo }: DocumentoIdentidadExtraido): void {
    this.fotoIdentidadAvalistaUrl.set(publicUrl);
    this.fotoIdentidadAvalistaArchivo.set(archivo);
    this.formAvalista.patchValue({
      ...(datos.tipoDocumentoDetectado ? { tipoDocumento: datos.tipoDocumentoDetectado } : {}),
      ...(datos.numeroDocumento ? { numeroDocumento: datos.numeroDocumento } : {}),
      ...(datos.fechaNacimiento ? { fechaNacimiento: datos.fechaNacimiento } : {}),
      ...(datos.nacionalidad ? { nacionalidad: datos.nacionalidad } : {})
    });
  }

  /**
   * Las mismas reglas que aplica motoya-api (`Cliente.crear`): el número depende del tipo de documento y el
   * apellido materno solo se exige con DNI (un carné de extranjería puede tener un solo apellido).
   */
  private validarSegunTipoDocumento(form: typeof this.formTitular | typeof this.formAvalista): void {
    const aplicar = (tipo: TipoDocumentoIdentidad): void => {
      const esDni = tipo === 'DNI';
      const { apellidoMaterno, numeroDocumento } = form.controls;
      apellidoMaterno.setValidators(esDni ? [Validators.required] : []);
      numeroDocumento.setValidators([Validators.required, Validators.pattern(esDni ? DNI : CARNET)]);
      apellidoMaterno.updateValueAndValidity({ emitEvent: false });
      numeroDocumento.updateValueAndValidity({ emitEvent: false });
    };
    aplicar(form.controls.tipoDocumento.value);
    form.controls.tipoDocumento.valueChanges.pipe(takeUntilDestroyed()).subscribe(aplicar);
  }

  /** Texto en rojo bajo el campo: vacío mientras no se haya tocado o esté bien. */
  protected errorDe(control: AbstractControl): string {
    if (!control.touched || !control.errors) return '';
    if (control.errors['required']) return 'Falta completar este campo';
    if (control.errors['min']) return 'El valor es demasiado bajo';
    const patron = String(control.errors['pattern']?.requiredPattern ?? '');
    if (patron.includes('@')) return 'Escribe un correo válido, como nombre@dominio.com';
    if (patron === String(DNI)) return 'El DNI tiene 8 dígitos';
    if (patron === String(CARNET)) return 'El carné tiene entre 6 y 15 letras o números';
    return 'Escribe solo números, mínimo 9';
  }

  /** Nombres de los campos que impiden avanzar, para decirlo junto al botón. */
  protected pendientes(form: FormGroup): string {
    return Object.entries(form.controls)
      .filter(([, control]) => control.invalid)
      .map(([campo]) => ETIQUETAS[campo] ?? campo)
      .join(', ');
  }

  /** `true` si se puede avanzar; si no, marca en rojo, muestra el resumen y lleva al primer campo con problema. */
  private revisar(form: FormGroup): boolean {
    if (form.valid) {
      this.intentoFallido.set(null);
      return true;
    }
    form.markAllAsTouched();
    this.intentoFallido.set(this.paso());
    setTimeout(() => {
      const campo = this.host.nativeElement.querySelector<HTMLElement>('form [formcontrolname].ng-invalid');
      campo?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      campo?.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
    });
    return false;
  }

  continuarTitular(): void {
    if (!this.revisar(this.formTitular)) return;
    // Defensivo — el botón ya queda [disabled] en el template (zonaBloqueaAvanceTitular()), esto cubre cualquier
    // otro disparador del submit (ej. Enter dentro de un input del form).
    if (this.zonaBloqueaAvanceTitular()) {
      return;
    }
    // Verificación de correo: NO bloquea el avance (2026-09-23, etapa 2 del plan de originación). El vendedor
    // sigue cargando documentos/aval/vehículo mientras el cliente busca el código, y el bloqueo se aplica recién
    // en Revisión (ver finalizar()).
    const datos = this.formTitular.getRawValue();
    this.guardando.set(true);
    this.error.set(null);

    const titularExistente = this.titular();
    const solicitudExistente = this.solicitud();

    if (titularExistente && solicitudExistente) {
      // El titular y la solicitud ya se crearon en esta misma corrida del
      // wizard (el ejecutivo retrocedió a este paso y volvió a tocar
      // "Continuar") — crearSolicitud() ya no se puede volver a llamar (el
      // backend rechaza una 2da solicitud para el mismo titular), así que
      // solo se actualiza la dirección/GPS y se avanza, sin recrear nada.
      this.api
        .actualizarContactoCliente(titularExistente.id, datos.telefono.trim() || null, datos.email.trim() || null)
        .pipe(switchMap(() => this.api.actualizarDireccionCliente(titularExistente.id, this.direccionDeFormulario(datos))))
        .subscribe({
          next: (cliente) => {
            this.titular.set(cliente);
            this.guardando.set(false);
            this.paso.set('documentos-titular');
          },
          error: (err: HttpErrorResponse) => this.manejarError(err)
        });
      return;
    }

    this.api
      .buscarClientePorDocumento(datos.tipoDocumento, datos.numeroDocumento)
      .pipe(
        catchError((err: HttpErrorResponse) =>
          err.status === 404 ? this.api.crearCliente(this.clienteDeFormulario(datos)) : throwError(() => err)
        ),
        // Se llama siempre (cliente creado o encontrado) — crearCliente no es
        // find-or-create, así que si el documento ya existía la dirección/GPS
        // tipeada en esta corrida del wizard se perdía sin este paso.
        switchMap((cliente) =>
          this.api
            .actualizarContactoCliente(cliente.id, datos.telefono.trim() || null, datos.email.trim() || null)
            .pipe(switchMap(() => this.api.actualizarDireccionCliente(cliente.id, this.direccionDeFormulario(datos))))
        ),
        switchMap((cliente) =>
          // documentosMinimosCompletos siempre false acá: la solicitud se crea
          // ANTES de que exista cualquier documento (el paso documentos-titular
          // es el siguiente). Nace INCOMPLETA y pasa a COMPLETA recién cuando el
          // vendedor pulsa «Enviar a evaluación» (finalizar()) — ver
          // MarcarSolicitudCompletaUseCase en motoya-api.
          this.api
            .crearSolicitud({ canal: 'TIENDA_ALIADA', titularId: cliente.id, documentosMinimosCompletos: false })
            .pipe(switchMap((solicitud) => of({ cliente, solicitud })))
        )
      )
      .subscribe({
        next: ({ cliente, solicitud }) => {
          this.titular.set(cliente);
          this.solicitud.set(solicitud);
          this.guardando.set(false);
          this.paso.set('documentos-titular');
          this.cargarHistorialTitular(cliente.tipoDocumento, cliente.numeroDocumento);
          this.registrarFotoIdentidadTitularSiExiste(solicitud.id);
          this.vincularPreCalificacionSiExiste(solicitud.id);
        },
        error: (err: HttpErrorResponse) => this.manejarError(err)
      });
  }

  /** Completa el vínculo pre-calificación↔solicitud (ver PreCalificacion.solicitudId en el backend) — best-effort, nunca bloquea el avance. */
  private vincularPreCalificacionSiExiste(solicitudId: string): void {
    const preCalificacionId = this.preCalificacionTitular()?.id;
    if (!preCalificacionId) return;
    this.preCalificacionApi.vincularSolicitud(preCalificacionId, solicitudId).subscribe({
      error: () => {
        /* No bloquea — el ciclo de retro-alimentación pierde este dato puntual, no la venta. */
      }
    });
  }

  /** Misma lógica que vincularPreCalificacionSiExiste, para el aval — acá la solicitud ya existía antes de llamar. */
  private vincularPreCalificacionAvalistaSiExiste(solicitudId: string): void {
    const preCalificacionId = this.preCalificacionAvalista()?.id;
    if (!preCalificacionId) return;
    this.preCalificacionApi.vincularSolicitud(preCalificacionId, solicitudId).subscribe({
      error: () => {
        /* No bloquea — el ciclo de retro-alimentación pierde este dato puntual, no la venta. */
      }
    });
  }

  /** La foto ya se subió a una carpeta de paso para leerla con el OCR (mt-documento-identidad-upload): al existir la solicitud se registra como DNI_FRENTE por Document Management (DEC-130, F4). */
  private registrarFotoIdentidadTitularSiExiste(solicitudId: string): void {
    const url = this.fotoIdentidadTitularUrl();
    if (!url) return;
    this.registrarDniPorDocumentManagement(solicitudId, this.fotoIdentidadTitularArchivo(), 'TITULAR', url).subscribe({
      next: (documento) => this.onDocumentoTitularSubido(documento),
      error: () => {
        /* No bloquea, pero tampoco se calla: el slot del frente en este paso queda vacío y se sube a mano. */
        this.error.set('No se pudo guardar la foto del documento (frente). Súbela en esta pantalla.');
      }
    });
  }

  protected onDocumentoTitularSubido(documento: DocumentoSolicitudResponse): void {
    this.documentosTitular.update((lista) => [...lista.filter((d) => d.tipo !== documento.tipo), documento]);
  }

  protected documentoDe(lista: DocumentoSolicitudResponse[], tipo: TipoDocumentoSolicitud): DocumentoSolicitudResponse | null {
    return lista.find((d) => d.tipo === tipo) ?? null;
  }

  continuarDocumentosTitular(): void {
    this.paso.set('avalista');
  }

  /** No bloquea el avance del wizard — si la consulta falla, simplemente no se muestra el aviso. */
  private cargarHistorialTitular(tipoDocumento: TipoDocumentoIdentidad, numeroDocumento: string): void {
    this.api.verificarHistorial(tipoDocumento, numeroDocumento).subscribe({
      next: (historial) => this.historialTitular.set(historial),
      error: () => this.historialTitular.set([])
    });
  }

  continuarAvalista(): void {
    if (!this.revisar(this.formAvalista)) return;
    // Defensivo — el botón ya queda [disabled] en el template (zonaBloqueaAvanceAvalista()).
    if (this.zonaBloqueaAvanceAvalista() || this.avalMutuoAvalista()) {
      return;
    }
    const solicitud = this.solicitud();
    if (!solicitud) return;

    const datos = this.formAvalista.getRawValue();
    this.guardando.set(true);
    this.error.set(null);

    const avalistaExistente = this.avalista();

    this.api
      .buscarClientePorDocumento(datos.tipoDocumento, datos.numeroDocumento)
      .pipe(catchError((err: HttpErrorResponse) => (err.status === 404 ? this.api.crearCliente(this.clienteDeFormulario(datos)) : throwError(() => err))))
      .pipe(
        switchMap((cliente) =>
          this.api
            .actualizarContactoCliente(cliente.id, datos.telefono.trim() || null, datos.email.trim() || null)
            .pipe(switchMap(() => this.api.actualizarDireccionCliente(cliente.id, this.direccionDeFormulario(datos))))
        ),
        switchMap((cliente) =>
          // Si ya había un aval guardado (se retrocedió a este paso), se
          // reemplaza en vez de agregar() — agregar() rechaza un 2do aval
          // para la misma solicitud, dejando el wizard sin forma de avanzar.
          (avalistaExistente
            ? this.api.reemplazarAvalista(solicitud.id, { clienteId: cliente.id, relacion: datos.relacion })
            : this.api.agregarAvalista(solicitud.id, { clienteId: cliente.id, relacion: datos.relacion })
          ).pipe(switchMap(() => of(cliente)))
        )
      )
      .subscribe({
        next: (cliente) => {
          this.avalista.set({ cliente, relacion: datos.relacion });
          this.guardando.set(false);
          this.paso.set('documentos-avalista');
          this.verificarRelacionCircularAvalista(cliente.id);
          this.registrarFotoIdentidadAvalistaSiExiste(solicitud.id);
          this.vincularPreCalificacionAvalistaSiExiste(solicitud.id);
        },
        error: (err: HttpErrorResponse) => this.manejarError(err)
      });
  }

  /** Misma lógica que registrarFotoIdentidadTitularSiExiste, para el aval. */
  private registrarFotoIdentidadAvalistaSiExiste(solicitudId: string): void {
    const url = this.fotoIdentidadAvalistaUrl();
    if (!url) return;
    this.registrarDniPorDocumentManagement(solicitudId, this.fotoIdentidadAvalistaArchivo(), 'AVALISTA', url).subscribe({
      next: (documento) => this.onDocumentoAvalistaSubido(documento),
      error: () => {
        /* No bloquea, pero tampoco se calla: el slot del frente en este paso queda vacío y se sube a mano. */
        this.error.set('No se pudo guardar la foto del documento (frente). Súbela en esta pantalla.');
      }
    });
  }

  /**
   * DEC-130 (F4): la foto se subió a una carpeta de paso para leerla con el OCR; el documento del expediente se registra por Document Management (con su dueño, la solicitud y su hash) volviendo a subir ese mismo archivo. Si eso falla, se registra como antes (la url de paso): el documento nunca se pierde.
   */
  private registrarDniPorDocumentManagement(
    solicitudId: string,
    archivo: File | null,
    rol: 'TITULAR' | 'AVALISTA',
    urlDePaso: string
  ): Observable<DocumentoSolicitudResponse> {
    const respaldo = () => this.api.registrarDocumento(solicitudId, { rol, tipo: 'DNI_FRENTE', url: urlDePaso });
    if (!archivo) return respaldo();
    return this.documentosSolicitud.subirYRegistrar(solicitudId, rol, 'DNI_FRENTE', archivo, 'DNI (frente)').pipe(catchError(() => respaldo()));
  }

  protected onDocumentoAvalistaSubido(documento: DocumentoSolicitudResponse): void {
    this.documentosAvalista.update((lista) => [...lista.filter((d) => d.tipo !== documento.tipo), documento]);
  }

  continuarDocumentosAvalista(): void {
    this.paso.set('vehiculo');
  }

  private tieneDniCompleto(documentos: DocumentoSolicitudResponse[]): boolean {
    // DEC-229: solo el frente es obligatorio; el reverso es solo registro.
    return documentos.some((d) => d.tipo === 'DNI_FRENTE');
  }

  /** No bloquea el avance del wizard — si la consulta falla, simplemente no se muestra el aviso. */
  private verificarRelacionCircularAvalista(clienteAvalistaId: string): void {
    const titular = this.titular();
    if (!titular) return;
    this.api.verificarRelacionCircular(titular.id, clienteAvalistaId).subscribe({
      next: (existe) => this.relacionCircularDetectada.set(existe),
      error: () => this.relacionCircularDetectada.set(false)
    });
  }

  continuarVehiculo(): void {
    if (!this.revisar(this.formVehiculo)) return;
    const solicitud = this.solicitud();
    if (!solicitud) return;

    this.guardando.set(true);
    this.error.set(null);

    const datos = this.formVehiculo.getRawValue();
    // Si ya había un vehículo guardado (se retrocedió a este paso), se
    // actualiza en vez de agregar() — agregar() rechaza un 2do vehículo para
    // la misma solicitud, dejando el wizard sin forma de avanzar.
    const request$ = this.vehiculo() ? this.api.actualizarVehiculo(solicitud.id, datos) : this.api.agregarVehiculo(solicitud.id, datos);

    request$.subscribe({
      next: (vehiculo) => {
        this.vehiculo.set(vehiculo);
        const intencion = this.pedidoPorPedir();
        const avanzar = (): void => {
          this.guardando.set(false);
          this.paso.set('referencias');
        };
        if (intencion) {
          this.registrarPedidoPorPedir(solicitud, intencion, avanzar);
        } else {
          avanzar();
        }
      },
      error: (err: HttpErrorResponse) => this.manejarError(err)
    });
  }

  agregarReferencia(): void {
    if (!this.revisar(this.formReferencia)) return;
    const solicitud = this.solicitud();
    if (!solicitud) return;

    const numero = this.referencias().length + 1;
    const datos = { ...this.formReferencia.getRawValue(), numero };
    this.guardando.set(true);
    this.error.set(null);

    this.api.agregarReferencia(solicitud.id, datos).subscribe({
      next: (referencia) => {
        this.referencias.update((lista) => [...lista, referencia]);
        this.formReferencia.reset({ nombres: '', apellidos: '', telefono: '', relacion: 'Amigo(a)' });
        this.guardando.set(false);
        this.mostrarFormReferencia.set(this.referencias().length < 3);
      },
      error: (err: HttpErrorResponse) => this.manejarError(err)
    });
  }

  continuarReferencias(): void {
    if (!this.puedeContinuarReferencias()) return;
    this.paso.set('revision');
  }

  finalizar(): void {
    // Último bloqueo de la verificación de correo (2026-09-23): acá es donde el dato tiene que estar firme.
    // El botón ya queda [disabled] en el template — esto es la defensa por si se llega igual.
    if (this.correoTitularPendienteDeVerificar()) {
      this.error.set(
        'El correo del titular sigue sin verificar. Vuelve al paso Titular: si el cliente ya tiene el código ' +
          'vigente, solo hay que escribirlo (no hace falta enviar uno nuevo).'
      );
      return;
    }
    const solicitud = this.solicitud();
    if (!solicitud) return;
    // Ya enviada (se reabrió para corregir algo): no hay nada que enviar de nuevo.
    if (solicitud.estado !== 'INCOMPLETA') {
      this.paso.set('completado');
      return;
    }
    this.guardando.set(true);
    this.error.set(null);
    // El acto explícito del vendedor (2026-10-12): recién acá la solicitud pasa al evaluador y se avisa a aval y referencias. El servidor
    // vuelve a comprobar que no falte nada y, si falta algo, responde con la lista.
    this.api.marcarSolicitudCompleta(solicitud.id).subscribe({
      next: (actualizada) => {
        this.solicitud.set(actualizada);
        this.guardando.set(false);
        this.paso.set('completado');
      },
      error: (err: HttpErrorResponse) => this.manejarError(err)
    });
  }

  nuevaSolicitud(): void {
    this.modoContinuar.set(false);
    this.titular.set(null);
    this.solicitud.set(null);
    this.avalista.set(null);
    this.vehiculo.set(null);
    this.referencias.set([]);
    this.documentosTitular.set([]);
    this.documentosAvalista.set([]);
    this.fotoIdentidadTitularUrl.set(null);
    this.fotoIdentidadAvalistaUrl.set(null);
    this.fotoIdentidadTitularArchivo.set(null);
    this.fotoIdentidadAvalistaArchivo.set(null);
    this.error.set(null);
    this.historialTitular.set([]);
    this.relacionCircularDetectada.set(false);
    this.antecedentesAvalista.set(null);
    this.avalMutuoAvalista.set(false);
    this.correoVerificado.set(false);
    this.errorDniTitular.set(undefined);
    this.errorDniAvalista.set(undefined);
    this.formTitular.reset({ tipoDocumento: 'DNI', ubicacion: UBICACION_VACIA, latitud: null, longitud: null });
    this.formAvalista.reset({
      tipoDocumento: 'DNI',
      relacion: 'Padre/Madre',
      ubicacion: UBICACION_VACIA,
      latitud: null,
      longitud: null
    });
    this.formVehiculo.reset({ anio: new Date().getFullYear() });
    this.formReferencia.reset({ relacion: 'Amigo(a)' });
    this.mostrarFormReferencia.set(true);
    this.paso.set('titular');
  }

  /** «Atrás» del pie de cada paso: lo ya guardado se conserva (los formularios no se vacían). */
  atras(): void {
    const i = this.pasoIndex();
    if (i > 0) {
      this.paso.set(this.pasos[i - 1].id);
    }
  }

  /**
   * Lo que todavía falta para que la solicitud pueda evaluarse, con el paso donde se completa. El wizard dejaba avanzar sin avisar nada
   * (todo es «opcional» hasta que el evaluador lo echa de menos). Es un aviso: no bloquea; la regla dura va en el servidor.
   */
  protected readonly faltantes = computed<{ texto: string; paso: Paso }[]>(() => {
    const faltan: { texto: string; paso: Paso }[] = [];
    if (!this.tieneDniCompleto(this.documentosTitular())) {
      faltan.push({ texto: 'DNI del titular (frente)', paso: 'documentos-titular' });
    }
    if (!this.avalista()) {
      faltan.push({ texto: 'Aval', paso: 'avalista' });
    } else if (!this.tieneDniCompleto(this.documentosAvalista())) {
      faltan.push({ texto: 'DNI del aval (frente)', paso: 'documentos-avalista' });
    }
    if (!this.vehiculo()) {
      faltan.push({ texto: 'Moto', paso: 'vehiculo' });
    }
    const referencias = this.referencias().length;
    if (referencias < MINIMO_REFERENCIAS) {
      faltan.push({ texto: `Referencias: ${referencias} de ${MINIMO_REFERENCIAS} mínimas`, paso: 'referencias' });
    }
    return faltan;
  });

  /** Datos de la moto que no son obligatorios pero que el evaluador y el contrato usan: se sugieren, no se exigen. */
  protected readonly recomendados = computed<string[]>(() => {
    const v = this.vehiculo();
    if (!v) return [];
    const sugeridos: string[] = [];
    if (!v.color?.trim()) sugeridos.push('Color de la moto');
    if (v.inicialIngresada == null) sugeridos.push('Inicial que el cliente puede dar');
    if (v.numeroPeriodos == null) sugeridos.push('Número de cuotas que pide el cliente');
    return sugeridos;
  });

  irAPaso(destino: string): void {
    const destinoIndex = this.pasos.findIndex((p) => p.id === destino);
    if (destinoIndex >= 0 && destinoIndex < this.pasoIndex()) {
      this.paso.set(destino as Paso);
    }
  }

  private manejarError(err: HttpErrorResponse): void {
    this.guardando.set(false);
    const detalle = typeof err.error === 'object' && err.error && 'detail' in err.error ? String(err.error.detail) : null;
    this.error.set(detalle ?? 'No se pudo guardar. Verifica los datos e intenta nuevamente.');
    // El aviso vive arriba de la página: en un paso largo (móvil) el vendedor tocaba «Continuar» y no veía nada.
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
