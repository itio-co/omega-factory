import type { SiteIn } from './hierarchy';

export type NodeDef = {
  id: string;
  place: SiteIn['place'];
  things?: number;
  type: 'factory' | 'supplier' | 'market';
  name: string;
  lon: number;
  lat: number;
  rows: [string, string][];
  note: string;
};
export type EdgeDef = {
  from: string;
  to: string;
  res: 'ore' | 'ingot' | 'frame' | 'gear';
  vol: number;
};

// One data set drives both views: the same nodes and edges, placed by geography or by flow.
export const NODES: NodeDef[] = [
  {
    id: 'f1',
    place: {
      continent: 'Asia',
      cc: 'THA',
      country: 'Thailand',
      region: 'Central',
      city: 'Bangkok',
    },
    type: 'factory',
    name: 'First Light',
    lon: 100.5,
    lat: 13.75,
    rows: [
      ['Level', '2'],
      ['Things', '7'],
    ],
    note: 'Your main factory, in Bangkok. Open it to edit the board inside.',
  },
  {
    id: 'f2',
    place: { continent: 'Asia', cc: 'JPN', country: 'Japan', region: 'Kansai', city: 'Osaka' },
    type: 'factory',
    name: 'Gearworks',
    lon: 135.5,
    lat: 34.7,
    rows: [
      ['Level', '1'],
      ['Things', '4'],
    ],
    note: 'Second factory, in Osaka, fed by a transport link from First Light.',
  },
  {
    id: 's1',
    place: {
      continent: 'Oceania',
      cc: 'AUS',
      country: 'Australia',
      region: 'Western Australia',
      city: 'Newman',
    },
    type: 'supplier',
    name: 'Pilbara ore',
    lon: 119.75,
    lat: -23.35,
    rows: [
      ['Sells', 'Ore'],
      ['Price', '2 CR'],
    ],
    note: 'Ore from Newman: rail to Port Hedland, a sea lane through the Lombok Strait, then trucks.',
  },
  {
    id: 's2',
    place: {
      continent: 'Africa',
      cc: 'ZAF',
      country: 'South Africa',
      region: 'Northern Cape',
      city: 'Sishen',
    },
    type: 'supplier',
    name: 'Sishen ore',
    lon: 23,
    lat: -27.75,
    rows: [
      ['Sells', 'Ore'],
      ['Price', '2 CR'],
    ],
    note: 'Ore from South Africa: rail to Saldanha, round the Cape of Good Hope and through Malacca.',
  },
  {
    id: 'c1',
    place: {
      continent: 'Europe',
      cc: 'NLD',
      country: 'Netherlands',
      region: 'South Holland',
      city: 'Rotterdam',
    },
    type: 'market',
    name: 'Frame buyer',
    lon: 4.5,
    lat: 51.9,
    rows: [
      ['Buys', 'Frame'],
      ['Pays', '110 CR'],
    ],
    note: 'Customer in Rotterdam.',
  },
  {
    id: 'c2',
    place: {
      continent: 'North America',
      cc: 'USA',
      country: 'United States',
      region: 'California',
      city: 'Los Angeles',
    },
    type: 'market',
    name: 'Gear buyer',
    lon: -118.2,
    lat: 34.0,
    rows: [
      ['Buys', 'Gear'],
      ['Pays', '48 CR'],
    ],
    note: 'Customer in Los Angeles.',
  },
  {
    id: 'c3',
    place: {
      continent: 'Europe',
      cc: 'DEU',
      country: 'Germany',
      region: 'North Rhine-Westphalia',
      city: 'Duisburg',
    },
    type: 'market',
    name: 'Duisburg buyer',
    lon: 6.76,
    lat: 51.43,
    rows: [
      ['Buys', 'Frame'],
      ['Pays', '104 CR'],
    ],
    note: 'Customer in Duisburg, reached by the China-Europe rail corridor.',
  },
  {
    id: 'c4',
    place: {
      continent: 'North America',
      cc: 'USA',
      country: 'United States',
      region: 'New Jersey',
      city: 'New York',
    },
    type: 'market',
    name: 'Harbour buyer',
    lon: -74.1,
    lat: 40.8,
    rows: [
      ['Buys', 'Gear'],
      ['Pays', '52 CR'],
    ],
    note: 'Customer in New York harbour, by sea through the Panama Canal.',
  },
];
export const EDGES: EdgeDef[] = [
  { from: 's1', to: 'f1', res: 'ore', vol: 24 },
  { from: 's2', to: 'f1', res: 'ore', vol: 16 },
  { from: 'f1', to: 'c1', res: 'frame', vol: 18 },
  { from: 'f1', to: 'f2', res: 'ingot', vol: 12 },
  { from: 'f2', to: 'c2', res: 'gear', vol: 9 },
  { from: 'f1', to: 'c3', res: 'frame', vol: 8 },
  { from: 'f2', to: 'c4', res: 'gear', vol: 7 },
];
