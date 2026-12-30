export type ElementId = 'anemo' | 'geo' | 'electro' | 'dendro' | 'hydro' | 'pyro' | 'cryo';

export interface ElementDef {
  id: ElementId;
  name: string;
  glyph: string;
  hex: number;
  css: string;
  skillName: string;
  burstName: string;
  skillCd: number;
  skillDesc: string;
  burstDesc: string;
}

export const ELEMENTS: ElementDef[] = [
  {
    id: 'anemo',
    name: 'Bayu',
    glyph: 'By',
    hex: 0x5fe0c0,
    css: '#5fe0c0',
    skillName: 'Pusaran Angin',
    burstName: 'Mata Badai',
    skillCd: 6,
    skillDesc: 'Tarikan singkat yang menyebarkan elemen pada musuh.',
    burstDesc: 'Badai bergerak yang menyerap elemen pertama lalu mengubah tick menjadi elemen tersebut.',
  },
  {
    id: 'geo',
    name: 'Bhumi',
    glyph: 'Bh',
    hex: 0xf2c14e,
    css: '#f2c14e',
    skillName: 'Tugu Benteng',
    burstName: 'Kubu Perisai',
    skillCd: 7,
    skillDesc: 'Pilar batu beresonansi tiap 2s.',
    burstDesc: 'Dinding setengah lingkaran penyerap damage; sebagian absorbed damage jadi shockwave.',
  },
  {
    id: 'electro',
    name: 'Vajra',
    glyph: 'Vj',
    hex: 0xb07cff,
    css: '#b07cff',
    skillName: 'Simpul Kilat',
    burstName: 'Sangkar Guntur',
    skillCd: 6,
    skillDesc: 'Node petir menghubungkan karakter ke musuh terdekat (tali kilat 8s).',
    burstDesc: 'Kubah petir; setiap reaksi di dalamnya memulihkan energy elemen berikutnya + shockwave.',
  },
  {
    id: 'dendro',
    name: 'Vana',
    glyph: 'Vn',
    hex: 0x86d14a,
    css: '#86d14a',
    skillName: 'Mekar Rimba',
    burstName: 'Kanopi Wanua',
    skillCd: 7,
    skillDesc: 'Menanam Benih di tanah (bukan ledak instan).',
    burstDesc: 'Mempercepat kematangan Benih; reaksi di bawahnya mengubah tier menjadi varian ledakan/area.',
  },
  {
    id: 'hydro',
    name: 'Tirta',
    glyph: 'Tr',
    hex: 0x3fb6f5,
    css: '#3fb6f5',
    skillName: 'Tabir Arus',
    burstName: 'Kunci Samudra',
    skillCd: 6,
    skillDesc: 'Tirai air mengikuti karakter, heal berkala + bersihkan debuff ringan.',
    burstDesc: 'Menarik musuh ke tengah + menempelkan Tanda Pusaran.',
  },
  {
    id: 'pyro',
    name: 'Agni',
    glyph: 'Ag',
    hex: 0xff6a3d,
    css: '#ff6a3d',
    skillName: 'Tebasan Bara',
    burstName: 'Vonis Surya',
    skillCd: 6,
    skillDesc: 'Tebasan maju, meninggalkan 1 Bara (maks 5).',
    burstDesc: 'Menghantamkan tombak api, mengonsumsi semua Bara untuk multiplier AoE + Tanah Hangus.',
  },
  {
    id: 'cryo',
    name: 'Hima',
    glyph: 'Hm',
    hex: 0xa8ecff,
    css: '#a8ecff',
    skillName: 'Tombak Beku',
    burstName: 'Ranah Ibnu Es',
    skillCd: 6,
    skillDesc: 'Tusukan es menanam Tumpukan Rapuh (maks 3).',
    burstDesc: 'Membekukan lantai, memperlambat attack/move speed; stack ke-3 memicu Ledakan Pecah.',
  },
];

export const ELEMENT_ORDER: ElementId[] = ELEMENTS.map((e) => e.id);
export const ELEMENT_BY_ID = Object.fromEntries(ELEMENTS.map((e) => [e.id, e])) as Record<ElementId, ElementDef>;

const ENEMY_CONFIG = {
  slime: { hp: 120, dmg: 55, respawn: 60 },
  goblin: { hp: 250, dmg: 85, respawn: 60 },
  wolf: { hp: 190, dmg: 75, respawn: 65 },
  mage: { hp: 165, dmg: 85, respawn: 70 },
  boss: {
    hp: 3000,
    respawn: 300,
    slamDmg: 180,
    throwDmg: 140,
    spikeDmg: 150,
    spinDmg: 95,
    enrageAt: 0.5,
    staggerAt: 700,
    staggerDur: 3.2,
  },
};

export const CONFIG = {
  // Pemain
  maxHp: 1000,
  maxStamina: 100,
  walkSpeed: 5,
  runSpeed: 8.8,
  jumpSpeed: 8.6,
  gravity: 25,
  glideFall: 2.3,
  glideSpeed: 9,
  climbSpeed: 2.5,
  climbMinSlope: 1.22,
  climbReleaseSlope: 0.95,
  staminaRegen: 22,
  staminaSprint: 9,
  staminaGlide: 4.5,
  staminaClimb: 11,
  staminaDash: 15,
  switchCooldown: 1.8,
  // Saptarasa Attunement
  gemaSelarasDur: 0.6,
  retakHarmoniWindow: 4.0,
  retakMultiplier: 1.35,
  sharedSwitchCd: 1.8,
  reactionICD: 1.0,
  attackDamage: [42, 46, 62],
  attackRange: 3.1,
  attackArc: 2.15,
  attackDur: 0.48,
  attackLockRange: 6,
  attackEnergy: 14,
  dashSpeed: 23,
  dashDur: 0.22,
  dashCooldown: 0.95,
  // Musuh
  slime: ENEMY_CONFIG.slime,
  goblin: ENEMY_CONFIG.goblin,
  wolf: ENEMY_CONFIG.wolf,
  mage: ENEMY_CONFIG.mage,
  boss: ENEMY_CONFIG.boss,
  enemies: ENEMY_CONFIG,
  enemyStatusDur: 4,
  startElement: 'anemo' as ElementId,
  dayLength: 600,
  saveKey: 'pulau-angin-save-v1',
};
