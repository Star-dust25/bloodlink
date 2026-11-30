import { BANCOS_PIURA_CATALOGO } from '../config/api.config';

const HOSPITAL_NOMBRES_CORTOS: Record<string, string> = {
  'HOSP-MINSA-01': 'Hospital Santa Rosa',
  'HOSP-ESSALUD-04': 'Hospital Cayetano Heredia',
  'HOSP-MINSA-02': 'Hospital de Apoyo Sullana',
  'CLIN-PRIV-01': 'Clínica Miraflores',
};

export function formatHospital(hospitalId?: string | null): string {
  if (!hospitalId) return 'Hospital de la red';
  const corto = HOSPITAL_NOMBRES_CORTOS[hospitalId];
  if (corto) return corto;
  const catalogo = BANCOS_PIURA_CATALOGO.find((b) => b.id === hospitalId);
  return catalogo ? catalogo.nombre : hospitalId;
}

export function formatSectorHospital(hospitalId?: string | null): string {
  if (!hospitalId) return '';
  const item = BANCOS_PIURA_CATALOGO.find((b) => b.id === hospitalId);
  return item ? `${item.tipoInstitucion} · ${item.jurisdiccion}` : '';
}

export function formatFechaLegible(iso?: string | null): string {
  if (!iso) return 'Fecha no disponible';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return 'Fecha no disponible';

  const fechaParte = new Intl.DateTimeFormat('es-PE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
    .format(fecha)
    .replace(/\./g, '')
    .trim();

  const horaParte = new Intl.DateTimeFormat('es-PE', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(fecha)
    .trim();

  return `${fechaParte} · ${horaParte}`;
}

export function formatFechaCorta(iso?: string | null): string {
  if (!iso) return 'Reciente';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return 'Reciente';
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(fecha);
}

export function formatRol(rol?: string | null): string {
  switch (rol) {
    case 'MEDICO':
      return 'Médico';
    case 'PERSONAL_BANCO':
      return 'Personal de Banco';
    case 'COORDINADOR':
      return 'Coordinador';
    default:
      return rol || 'Usuario';
  }
}

export function formatUrgencia(urgencia?: string | null): string {
  switch (urgencia) {
    case 'ALTA_VITAL':
      return 'Emergencia vital';
    case 'MEDIA':
      return 'Prioridad media';
    default:
      return urgencia || 'Prioridad estándar';
  }
}

export function formatOrigenAsignacion(origen?: string | null): string {
  switch (origen) {
    case 'LOCAL':
      return 'Tu mismo hospital';
    case 'RED_EXTERNA':
      return 'Banco cercano de la red';
    case 'NINGUNO':
      return 'Sin stock disponible';
    default:
      return origen || 'En evaluación';
  }
}

export function formatEstadoSolicitud(estado?: string | null): string {
  switch (estado) {
    case 'En Espera de Donantes':
      return 'Buscando donantes';
    default:
      return estado || 'Registrada';
  }
}

export function formatAlertaCaducidad(alerta?: string | null): string {
  switch (alerta) {
    case 'VERDE':
      return 'Vigente';
    case 'AMARILLO':
      return 'Próxima a vencer';
    case 'ROJO':
      return 'Vencimiento crítico';
    default:
      return alerta || 'Vigente';
  }
}

export function formatNivelAbastecimiento(nivel?: string | null): string {
  switch (nivel) {
    case 'ESTABLE':
      return 'Nivel saludable';
    case 'CRITICO':
      return 'Stock bajo';
    default:
      return nivel || 'Nivel saludable';
  }
}

export function formatOrigenUnidad(origen?: string | null): string {
  switch (origen) {
    case 'DONACION_VOLUNTARIA':
      return 'Donación voluntaria';
    case 'CAMPANA_REGIONAL_MINSA':
      return 'Campaña regional';
    case 'REPOSICION_FAMILIAR':
      return 'Reposición familiar';
    default:
      return origen || 'Donación voluntaria';
  }
}

export function formatEventoNotificacion(evento?: string | null): string {
  switch (evento) {
    case 'UnidadRegistrada':
      return 'Nueva unidad registrada';
    case 'EstadoUnidadActualizado':
      return 'Cambio de estado de unidad';
    case 'UnidadProximaACaducar':
      return 'Unidades próximas a vencer';
    case 'EmergenciaReservada':
      return 'Reserva de emergencia confirmada';
    case 'SolicitudCancelada':
      return 'Solicitud cancelada';
    case 'StockCriticoDetectado':
      return 'Convocatoria de donantes enviada';
    default:
      return evento || 'Aviso del sistema';
  }
}

export function formatCanalNotificacion(canal?: string | null): string {
  switch (canal) {
    case 'ALERTA_PANEL':
    case 'IN_APP':
    case 'SISTEMA':
      return 'Sistema';
    case 'SMS':
      return 'SMS';
    case 'EMAIL':
      return 'Correo';
    default:
      return 'Sistema';
  }
}

const KNOWN_HOSPITAL_IDS_RE = /\b(HOSP-MINSA-01|HOSP-ESSALUD-04|HOSP-MINSA-02|CLIN-PRIV-01)\b/g;

function replaceKnownHospitals(text: string): string {
  return text.replace(KNOWN_HOSPITAL_IDS_RE, (id) => formatHospital(id));
}

function formatIsoDateShort(year: string, month: string, day: string): string {
  const date = new Date(Number(year), Number(month) - 1, Number(day), 12, 0, 0);
  if (Number.isNaN(date.getTime())) return `${year}-${month}-${day}`;
  return new Intl.DateTimeFormat('es-PE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
    .format(date)
    .replace(/\./g, '')
    .trim();
}

export function formatDestinatarioNotificacion(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return 'Personal de la red';

  const cleanUpper = trimmed.toUpperCase();
  if (cleanUpper === 'COORDINACION_REGIONAL_PIURA') {
    return 'Coordinador regional · Piura';
  }
  if (cleanUpper === 'PANEL_TRAZABILIDAD') {
    return 'Historial de unidades';
  }

  if (trimmed.startsWith('DESPACHO:')) {
    const rest = trimmed.slice('DESPACHO:'.length).trim();
    const parts = rest.split('->').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 2) {
      if (parts[0] === parts[1]) {
        return `Banco de sangre · ${formatHospital(parts[0])}`;
      }
      return `${formatHospital(parts[0])} a ${formatHospital(parts[1])}`;
    }
    if (parts.length === 1) {
      return `Banco de sangre · ${formatHospital(parts[0])}`;
    }
  }

  if (trimmed.startsWith('COORDINADOR_RED:')) {
    const hosp = trimmed.slice('COORDINADOR_RED:'.length).trim();
    return hosp ? `Coordinador · ${formatHospital(hosp)}` : 'Coordinador';
  }

  if (trimmed.startsWith('PERSONAL_BANCO:')) {
    const hosp = trimmed.slice('PERSONAL_BANCO:'.length).trim();
    return hosp ? `Personal de banco · ${formatHospital(hosp)}` : 'Personal de banco';
  }

  if (trimmed.startsWith('BANCO:')) {
    const hosp = trimmed.slice('BANCO:'.length).trim();
    return hosp ? `Personal de banco · ${formatHospital(hosp)}` : 'Personal de banco';
  }

  if (trimmed.startsWith('MEDICO:')) {
    const hosp = trimmed.slice('MEDICO:'.length).trim();
    return hosp ? `Médico · ${formatHospital(hosp)}` : 'Médico';
  }

  if (trimmed.startsWith('DONANTE:')) {
    const rest = trimmed.slice('DONANTE:'.length).trim();
    return rest ? `Donante · ${replaceKnownHospitals(rest)}` : 'Donante voluntario';
  }

  let cleaned = trimmed
    .replace(/^(?:SMS|EMAIL):\s*/i, '')
    .replace(/\s*\(DON-[A-Z0-9-]+\)/gi, '')
    .trim();

  cleaned = replaceKnownHospitals(cleaned);
  return cleaned || 'Personal de la red';
}

export function formatMensajeNotificacion(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return 'Aviso del sistema.';

  let text = trimmed
    .replace(/^ALERTA\s+CADUCIDAD\s*\[(?:ROJO|AMARILLO|VERDE)\]\s*:\s*/i, '')
    .replace(/^\[MINSA\s+BloodLink\]\s*/i, '')
    .replace(/^STOCK\s+CR[ÍI]TICO\s+DETECTADO/i, 'Stock crítico detectado');

  text = replaceKnownHospitals(text)
    .replace(/\ben\s+banco\s+(Hospital|Clínica)/gi, 'en $1')
    .replace(/\(\s*LOCAL\s*\)/g, '(stock local)')
    .replace(/\(\s*RED_EXTERNA\s*\)/g, '(red regional)')
    .replace(/\s*->\s*/g, ' a ');

  text = text.replace(
    /vence\s+el\s+(\d{4}-\d{2}-\d{2})\s*\(\s*-(\d+)\s*d[íi]as?\s+restantes\s*\)/gi,
    (_m, fecha: string, diasStr: string) => {
      const dias = Number(diasStr);
      return `venció el ${fecha} (vencida hace ${dias} ${dias === 1 ? 'día' : 'días'})`;
    }
  );

  text = text.replace(
    /\(\s*-(\d+)\s*d[íi]as?\s+restantes\s*\)/gi,
    (_m, diasStr: string) => {
      const dias = Number(diasStr);
      return `(vencida hace ${dias} ${dias === 1 ? 'día' : 'días'})`;
    }
  );

  text = text.replace(/\(\s*0\s*d[íi]as?\s+restantes\s*\)/gi, '(vence hoy)');

  text = text.replace(
    /\(\s*(\d+)\s*d[íi]as?\s+restantes\s*\)/gi,
    (_m, diasStr: string) => {
      const dias = Number(diasStr);
      return `(vence en ${dias} ${dias === 1 ? 'día' : 'días'})`;
    }
  );

  text = text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_m, y: string, mo: string, d: string) =>
    formatIsoDateShort(y, mo, d)
  );

  text = text.trim();
  if (text && !/[.!?]$/.test(text)) {
    text += '.';
  }
  return text;
}

export function esNotificacionVencida(notif: {
  evento?: string | null;
  mensaje?: string | null;
}): boolean {
  const msg = notif.mensaje ?? '';
  return (
    /\[ROJO\]/i.test(msg) ||
    /\(\s*-\d+\s*d[íi]as?/i.test(msg) ||
    /\bvencid[ao]\b/i.test(msg) ||
    /\bvenci[oó]\b/i.test(msg)
  );
}

export function formatTipoNotificacion(notif: {
  evento?: string | null;
  canal?: string | null;
  mensaje?: string | null;
}): string {
  const evento = notif.evento ?? '';
  const msg = notif.mensaje ?? '';

  if (evento === 'UnidadProximaACaducar') {
    return esNotificacionVencida(notif) ? 'Unidad vencida' : 'Próxima a vencer';
  }

  if (evento === 'StockCriticoDetectado') {
    if (
      notif.canal === 'SMS' ||
      notif.canal === 'EMAIL' ||
      /Estimado\(a\)/i.test(msg)
    ) {
      return 'Convocatoria a donantes';
    }
    return 'Stock crítico';
  }

  if (evento === 'EmergenciaReservada') return 'Reserva de emergencia';
  if (evento === 'SolicitudCancelada') return 'Solicitud cancelada';
  if (evento === 'UnidadRegistrada') return 'Unidad registrada';
  if (evento === 'EstadoUnidadActualizado') return 'Cambio de estado';

  if (/\[ROJO\]/i.test(msg) || /\(\s*-\d+\s*d[íi]as?/i.test(msg)) {
    return 'Unidad vencida';
  }
  if (/\[AMARILLO\]/i.test(msg)) {
    return 'Próxima a vencer';
  }

  return formatEventoNotificacion(evento);
}

export function toneForNotificacion(notif: {
  evento?: string | null;
  canal?: string | null;
  mensaje?: string | null;
}): 'neutral' | 'ok' | 'warning' | 'critical' | 'ink' {
  const evento = notif.evento ?? '';
  const msg = notif.mensaje ?? '';

  if (evento === 'UnidadProximaACaducar') {
    return esNotificacionVencida(notif) ? 'critical' : 'warning';
  }

  if (evento === 'StockCriticoDetectado') {
    if (
      notif.canal === 'SMS' ||
      notif.canal === 'EMAIL' ||
      /Estimado\(a\)/i.test(msg)
    ) {
      return 'ink';
    }
    return 'critical';
  }

  if (evento === 'SolicitudCancelada') return 'neutral';
  if (/\[ROJO\]/i.test(msg) || /\(\s*-\d+\s*d[íi]as?/i.test(msg)) return 'critical';
  if (/\[AMARILLO\]/i.test(msg)) return 'warning';
  return 'ink';
}

export function formatAccionAuditoria(accion?: string | null): string {
  switch (accion) {
    case 'REGISTRO_INICIAL':
      return 'Ingreso inicial al banco';
    case 'REGISTRAR_INGRESO_UNIDAD':
      return 'Registro de nueva unidad';
    case 'ACTUALIZAR_ESTADO_UNIDAD':
      return 'Actualización de estado';
    case 'RESERVA_AUTOMATICA_MATCHING':
      return 'Reserva para emergencia';
    case 'RESERVA_SOAP_LEGACY':
      return 'Reserva en hospital conectado';
    case 'CONFIRMAR_TRANSFUSION':
      return 'Transfusión realizada';
    case 'LIBERAR_RESERVA_POR_CANCELACION':
      return 'Unidad liberada por cancelación';
    case 'VENCIMIENTO_AUTOMATICO_UNIDAD':
      return 'Unidad marcada como vencida';
    default:
      return accion || 'Movimiento registrado';
  }
}

export function formatEstadoUnidad(estado?: string | null): string {
  if (!estado) return 'Disponible';
  return estado === 'Caducada' ? 'Vencida' : estado;
}

export function formatTransicionEstado(
  anterior: string | null | undefined,
  nuevo: string
): string {
  const ant = (anterior ?? '').trim();
  const nuevoFmt = formatEstadoUnidad(nuevo);
  if (
    !ant ||
    ant.toUpperCase() === 'NINGUNO' ||
    ant.toLowerCase() === (nuevo || '').trim().toLowerCase()
  ) {
    return `Registrada como ${nuevoFmt}`;
  }
  return `${formatEstadoUnidad(ant)} a ${nuevoFmt}`;
}

export function formatDetalleEventoTrazabilidad(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return 'Movimiento registrado en la cadena de custodia.';

  let text = trimmed
    .replace(
      /Bloqueo\s+at[óo]mico\s+FOR\s+UPDATE\s+SKIP\s+LOCKED\s+en\s+([A-Z0-9-]+)/gi,
      (_m, id: string) => `Reserva automática de stock en ${formatHospital(id)}`
    )
    .replace(
      /Reserva\s+v[íi]a\s+ServicioBloodLinkSOAP\s+en\s+([A-Z0-9-]+)/gi,
      (_m, id: string) => `Reserva coordinada desde la red regional en ${formatHospital(id)}`
    )
    .replace(/ServicioBloodLinkSOAP/gi, 'la red regional')
    .replace(
      /Ingreso\s+inicial\s+en\s+banco\s+([A-Z0-9-]+)/gi,
      (_m, id: string) => `Ingreso inicial en ${formatHospital(id)}`
    );

  text = replaceKnownHospitals(text)
    .replace(/\ben\s+banco\s+(Hospital|Clínica)/gi, 'en $1')
    .replace(/\s*->\s*/g, ' a ')
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_m, y: string, mo: string, d: string) =>
      formatIsoDateShort(y, mo, d)
    )
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (text && !/[.!?]$/.test(text)) {
    text += '.';
  }
  return text;
}

export function extraerCodigoSolicitud(raw?: string | null): string | null {
  if (!raw) return null;
  const match = /\b(SOL-\d{4}-[A-Z0-9-]+)\b/i.exec(raw);
  return match ? match[1].toUpperCase() : null;
}

export function formatFechaSoloDia(iso?: string | null): string {
  const clean = (iso ?? '').trim();
  if (!clean) return 'Sin fecha';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (match) {
    return formatIsoDateShort(match[1], match[2], match[3]);
  }
  const date = new Date(clean);
  if (Number.isNaN(date.getTime())) return clean;
  return new Intl.DateTimeFormat('es-PE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
    .format(date)
    .replace(/\./g, '')
    .trim();
}

const LOWERCASE_NAME_PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y']);

export function formatNombrePersona(raw?: string | null): string {
  const clean = (raw ?? '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'Donante voluntario';

  return clean
    .split(' ')
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && LOWERCASE_NAME_PARTICLES.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export function formatDniProtegido(raw?: string | null): string {
  const clean = (raw ?? '').trim();
  if (!clean) return 'DNI ****';
  return /^DNI\b/i.test(clean) ? clean : `DNI ${clean}`;
}
