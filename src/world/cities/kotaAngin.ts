export interface CityLandmark {
  id: string;
  name: string;
  x: number;
  z: number;
  kind: 'gate' | 'tower' | 'market' | 'shrine' | 'hub';
}

export interface CityAmbient {
  musicMood: 'day' | 'night' | 'combat';
  fogColor: string;
  windStrength: number;
}

export const KOTA_ANGIN = {
  id: 'kota-angin',
  name: 'Kota Angin',
  region: 'Bayu',
  spawn: { x: -36, z: -58 },
  landmarks: [
    { id: 'gerbang-nomaden', name: 'Gerbang Nomaden', x: -40, z: -62, kind: 'gate' },
    { id: 'menara-angin', name: 'Menara Angin', x: -30, z: -50, kind: 'tower' },
    { id: 'pasar-angin', name: 'Pasar Angin', x: -34, z: -56, kind: 'market' },
    { id: 'kuil-bayu', name: 'Kuil Bayu', x: -42, z: -48, kind: 'shrine' },
    { id: 'hub-resonansi', name: 'Hub Resonansi', x: -36, z: -58, kind: 'hub' },
  ] as CityLandmark[],
  ambient: {
    musicMood: 'day',
    fogColor: '#bfe9ff',
    windStrength: 0.6,
  } as CityAmbient,
  unlockOrder: 0,
  description:
    'Kota pembuka wilayah Bayu: gerbang nomaden dan menara angin. Dari sini perjalanan Aetheris/Vespera memulai resonansi Cakra Agung.',
};

export const CITIES = [KOTA_ANGIN] as const;
export type CityId = (typeof CITIES)[number]['id'];
