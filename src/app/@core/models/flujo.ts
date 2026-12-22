export type EstadoSyllabus =
  | 'activo'
  | 'asignado'
  | 'en_revision'
  | 'rechazado'
  | 'expirado'
  | 'cancelado'
  | 'aprobado';

export interface HistorialEstado {
  estado: string;
  fecha?: string;
  tercero_id?: number;
  tercero_documento?: string;
  observacion?: string;
}

export interface Flujo {
  asignado_a?: number;
  asignado_a_documento?: string;
  asignado_por?: number;
  asignado_por_documento?: string;
  fecha_asignacion?: string;
  fecha_limite?: string;
  fecha_envio?: string;
  fecha_ultima_decision?: string;
  ultima_decision_por?: number;
  motivo_rechazo?: string;
  historial?: HistorialEstado[];
}

export interface AsignarRequest {
  documento?: string;
  documento_docente: string;
  fecha_limite: string;
  syllabus_code?: string;
  espacio_academico_id?: number;
  proyecto_curricular_ids?: number[];
  plan_estudios_ids?: number[];
  observacion?: string;
}

// Asignación pre-flujo de una propuesta de syllabus a un docente. Vive en un
// bloque propio ("asignacion"), separado del campo "flujo" del proceso oficial
// de aprobación, y no define estado: la propuesta nunca entra al flujo.
export interface AsignacionPropuesta {
  asignado_a?: number;
  asignado_a_documento?: string;
  asignado_por?: number;
  asignado_por_documento?: string;
  fecha_asignacion?: string;
  fecha_limite?: string;
  observacion?: string;
}

// Cuerpo de POST /flujo/crear-propuesta: crea la propuesta con su
// caracterización manual, sin asignación (la asignación se decide después
// desde el listado). Pre-flujo: el documento no tiene estado.
export interface CrearPropuestaRequest {
  documento?: string;
  propuesta_nombre: string;
  propuesta_creditos: number;
  propuesta_htd: number;
  propuesta_htc: number;
  propuesta_hta: number;
  propuesta_tipo: string;
  propuesta_clasificacion: string;
  propuesta_area_formacion: string;
  propuesta_modalidad: string;
  propuesta_caracter: string;
  proyecto_curricular_ids: number[];
  plan_estudios_ids: number[];
}

// Cuerpo de PUT /flujo/propuesta/{id}/asignar: asigna una propuesta
// existente a un docente (pre-flujo, sin estado).
export interface AsignarPropuestaRequest {
  documento?: string;
  documento_docente: string;
  fecha_limite: string;
  observacion?: string;
}

export interface TransicionRequest {
  documento?: string;
  observacion?: string;
  fecha_limite?: string;
  motivo_rechazo?: string;
  numeroActa?: string;
  archivo?: string;
}

export interface Docente {
  Id: number;
  NombreCompleto: string;
  UsuarioWSO2?: string;
}
