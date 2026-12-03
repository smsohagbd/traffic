import fs from "node:fs";
import path from "node:path";
import { Reader, type AsnResponse, type CityResponse } from "mmdb-lib";

export interface LocalGeoIpResult {
  country: string | null;
  region: string | null;
  regionCode: string | null;
  city: string | null;
  postalCode: string | null;
  continent: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
  asn: number | null;
  asOrganization: string | null;
}

type ReadersState = {
  initialized: boolean;
  cityReader: Reader<CityResponse> | null;
  asnReader: Reader<AsnResponse> | null;
};

const state: ReadersState = {
  initialized: false,
  cityReader: null,
  asnReader: null,
};

function resolveMmdbPath(envKey: string, defaultFilename: string): string {
  const configured = process.env[envKey]?.trim();
  if (configured) return path.resolve(configured);
  return path.join(process.cwd(), "data", defaultFilename);
}

function loadReader<T extends object>(filePath: string): Reader<T> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    if (!buf || buf.byteLength < 1024) return null;
    return new Reader<T>(buf);
  } catch {
    return null;
  }
}

function ensureReaders(): ReadersState {
  if (state.initialized) return state;
  state.initialized = true;
  if (typeof process === "undefined" || !process.versions?.node) {
    return state;
  }
  state.cityReader = loadReader<CityResponse>(
    resolveMmdbPath("GEOIP_CITY_DB", "GeoLite2-City.mmdb")
  );
  state.asnReader = loadReader<AsnResponse>(
    resolveMmdbPath("GEOIP_ASN_DB", "GeoLite2-ASN.mmdb")
  );
  return state;
}

/**
 * Look up Country, City, Timezone, and ASN from local GeoLite2 `.mmdb` files (<1ms).
 * Returns `null` if neither database file is present or the IP cannot be parsed.
 */
export function lookupLocalGeoIp(ip: string): LocalGeoIpResult | null {
  if (!ip) return null;
  const { cityReader, asnReader } = ensureReaders();
  if (!cityReader && !asnReader) return null;

  let cityData: CityResponse | null = null;
  let asnData: AsnResponse | null = null;

  try {
    if (cityReader) cityData = cityReader.get(ip);
  } catch {
    cityData = null;
  }
  try {
    if (asnReader) asnData = asnReader.get(ip);
  } catch {
    asnData = null;
  }

  if (!cityData && !asnData) return null;

  const sub = cityData?.subdivisions?.[0];
  const lat = cityData?.location?.latitude;
  const lon = cityData?.location?.longitude;
  const asnNum = asnData?.autonomous_system_number;

  return {
    country: cityData?.country?.iso_code ?? cityData?.registered_country?.iso_code ?? null,
    region: sub?.names?.en ?? null,
    regionCode: sub?.iso_code ?? null,
    city: cityData?.city?.names?.en ?? null,
    postalCode: cityData?.postal?.code ?? null,
    continent: cityData?.continent?.code ?? null,
    latitude: typeof lat === "number" && Number.isFinite(lat) ? lat : null,
    longitude: typeof lon === "number" && Number.isFinite(lon) ? lon : null,
    timezone: cityData?.location?.time_zone ?? null,
    asn: typeof asnNum === "number" && Number.isFinite(asnNum) ? asnNum : null,
    asOrganization: asnData?.autonomous_system_organization ?? null,
  };
}
