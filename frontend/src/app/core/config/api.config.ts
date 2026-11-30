import { environment } from '../../../environments/environment';

export const API_CONFIG = {
  apiV1: environment.apiUrl,
  soapV1: '/soap/v1/interoperabilidad',
  health: '/health',
} as const;

export interface BancoCatalogoItem {
  id: string;
  nombre: string;
  nombreCorto: string;
  tipoInstitucion: 'MINSA' | 'EsSalud' | 'Privada';
  direccion: string;
  lat: number;
  lng: number;
  coordenadas: string;
  jurisdiccion: string;
  esLegacySoap: boolean;
}

export const BANCOS_PIURA_CATALOGO: readonly BancoCatalogoItem[] = [
  {
    id: 'HOSP-MINSA-01',
    nombre: 'Hospital de la Amistad Perú-Corea Santa Rosa II-2',
    nombreCorto: 'Hospital Santa Rosa',
    tipoInstitucion: 'MINSA',
    direccion: 'Av. Grau con Av. Chulucanas s/n, Veintiséis de Octubre, Piura',
    lat: -5.18377,
    lng: -80.66561,
    coordenadas: '-5.18377,-80.66561',
    jurisdiccion: 'Piura Oeste',
    esLegacySoap: false,
  },
  {
    id: 'HOSP-ESSALUD-04',
    nombre: 'Hospital Regional José Cayetano Heredia',
    nombreCorto: 'Hospital Cayetano Heredia',
    tipoInstitucion: 'EsSalud',
    direccion: 'Av. Independencia s/n, Urb. Miraflores, Castilla, Piura',
    lat: -5.18673,
    lng: -80.62260,
    coordenadas: '-5.18673,-80.62260',
    jurisdiccion: 'Castilla',
    esLegacySoap: true,
  },
  {
    id: 'HOSP-MINSA-02',
    nombre: 'Hospital de Apoyo II-2 Sullana',
    nombreCorto: 'Hospital de Apoyo Sullana',
    tipoInstitucion: 'MINSA',
    direccion: 'Av. José de Lama / Sector Nuevo Sullana, Sullana',
    lat: -4.90639,
    lng: -80.72528,
    coordenadas: '-4.90639,-80.72528',
    jurisdiccion: 'Sullana',
    esLegacySoap: false,
  },
  {
    id: 'CLIN-PRIV-01',
    nombre: 'Clínica Miraflores (Auna Piura)',
    nombreCorto: 'Clínica Miraflores',
    tipoInstitucion: 'Privada',
    direccion: 'Calle Las Dalias A-12, Urb. Miraflores, Castilla, Piura',
    lat: -5.19435,
    lng: -80.62269,
    coordenadas: '-5.19435,-80.62269',
    jurisdiccion: 'Castilla',
    esLegacySoap: false,
  },
] as const;

export const GRUPOS_SANGUINEOS = ['O', 'A', 'B', 'AB'] as const;
export const FACTORES_RH = ['+', '-'] as const;
