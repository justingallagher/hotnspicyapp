import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';

const [censusArchive, usgsArchive] = process.argv.slice(2);
if (!censusArchive || !usgsArchive) {
  throw new Error('Usage: node scripts/build-us-geography.mjs CENSUS_ZCTA.zip USGS_POPULATED_PLACES.zip');
}

const stateCodes = {
  '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE',
  '11': 'DC', '12': 'FL', '13': 'GA', '15': 'HI', '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA',
  '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA', '26': 'MI', '27': 'MN',
  '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ', '35': 'NM',
  '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI',
  '45': 'SC', '46': 'SD', '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA',
  '54': 'WV', '55': 'WI', '56': 'WY', '60': 'AS', '66': 'GU', '69': 'MP', '72': 'PR', '74': 'UM',
  '78': 'VI'
};

function* readRows(archive, member, requiredFields) {
  const text = execFileSync('unzip', ['-p', archive, member], {
    encoding: 'utf8',
    maxBuffer: 100 * 1024 * 1024
  });
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const columns = header.split('|').map((value) => value.trim());
  const positions = requiredFields.map((field) => columns.indexOf(field));
  if (positions.includes(-1)) {
    throw new Error(`Unexpected columns in ${archive}`);
  }

  for (const line of lines) {
    const values = line.split('|');
    yield positions.map((position) => values[position]?.trim() ?? '');
  }
}

function coordinates(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!latitude || !longitude || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new Error(`Invalid source coordinates: ${latitude}, ${longitude}`);
  }
  return [Number(lat.toFixed(5)), Number(lng.toFixed(5))];
}

const zips = {};
for (const [zip, lat, lng] of readRows(censusArchive, '*_Gaz_zcta_national.txt', ['GEOID', 'INTPTLAT', 'INTPTLONG'])) {
  if (!/^\d{5}$/.test(zip)) {
    throw new Error(`Invalid Census ZIP: ${zip}`);
  }
  zips[zip] = coordinates(lat, lng);
}

const initials = [...'abcdefghijklmnopqrstuvwxyz', 'other'];
const placeRows = new Map(initials.map((initial) => [initial, new Set()]));
const states = {};
for (const [name, featureClass, stateName, stateCode, county, lat, lng] of readRows(
  usgsArchive,
  'Text/PopulatedPlaces_National.txt',
  ['feature_name', 'feature_class', 'state_name', 'state_numeric', 'county_name', 'prim_lat_dec', 'prim_long_dec']
)) {
  const state = stateCodes[stateCode];
  if (featureClass !== 'Populated Place' || !state || !name) {
    continue;
  }
  states[state] = stateName;
  const initial = name.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')[0];
  const shard = placeRows.get(initial) ?? placeRows.get('other');
  shard.add(JSON.stringify([name, state, county, ...coordinates(lat, lng)]));
}

const zipCount = Object.keys(zips).length;
const placeCount = [...placeRows.values()].reduce((total, rows) => total + rows.size, 0);
if (zipCount < 30000 || placeCount < 100000) {
  throw new Error(`Incomplete source data: ${zipCount} ZIPs and ${placeCount} populated places`);
}

const dataDir = new URL('../public/data/', import.meta.url);
const placesDir = new URL('us-places.v1/', dataDir);
await mkdir(placesDir, { recursive: true });
await Promise.all([
  writeFile(new URL('us-zcta.v1.json', dataDir), `${JSON.stringify(zips)}\n`),
  ...[...placeRows].map(([initial, rows]) => writeFile(
    new URL(`${initial}.json`, placesDir),
    `{"states":${JSON.stringify(states)},"places":[\n${[...rows].sort().join(',\n')}\n]}\n`
  ))
]);
console.log(`Wrote ${zipCount} Census ZIPs and ${placeCount} USGS populated places.`);
