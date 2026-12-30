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
    skillName: 'Dorongan Angin',
    burstName: 'Mata Badai',
    skillCd: 6,
    skillDesc: 'Dorongan angin ke depan; bisa di-charge hingga 3 detik untuk dorongan lebih jauh.',
    burstDesc: 'Vortex yang menarik musuh dan memberikan damage di sekitar hingga durasi selesai.',
  },
  {
    id: 'geo',
    name: 'Bhumi',
    glyph: 'Bh',
    hex: 0xf2c14e,
    css: '#f2c14e',
    skillName: 'Pilar Resonansi',
    burstName: 'Kubu Batu',
    skillCd: 7,
    skillDesc: 'Memanggil pilar yang memancarkan damage resonansi dan memberikan tameng.',
    burstDesc: 'Menghantam tanah, memunculkan dinding batu 8 detik di sekeliling karakter dan damage resonansi.',
  },
  {
    id: 'electro',
    name: 'Vajra',
    glyph: 'Vj',
    hex: 0xb07cff,
    css: '#b07cff',
    skillName: 'Bola Petir',
    burstName: 'Awan Guntur',
    skillCd: 6,
    skillDesc: 'Melempar bola petir yang memantul antar musuh.',
    burstDesc: 'Memanggil awan hitam yang menyambar musuh di bawahnya; awan mengikuti musuh terdekat.',
  },
  {
    id: 'dendro',
    name: 'Vana',
    glyph: 'Vn',
    hex: 0x86d14a,
    css: '#86d14a',
    skillName: 'Sulur Vana',
    burstName: 'Mekar Vana',
    skillCd: 7,
    skillDesc: 'Melempar sulur tumbuhan, memperlambat musuh 2 detik; kemungkinan kecil stun 1 detik.',
    burstDesc: 'Memanggil bunga di field, damage Vana beberapa kali, meningkatkan peluang stun.',
  },
  {
    id: 'hydro',
    name: 'Tirta',
    glyph: 'Tr',
    hex: 0x3fb6f5,
    css: '#3fb6f5',
    skillName: 'Tetesan Tirta',
    burstName: 'Samudra Tirta',
    skillCd: 6,
    skillDesc: 'Tap: bola air pecah damage area auto-aim; hold: posisi menangkis lalu tembakan tetesan air.',
    burstDesc: 'Area air mengikuti karakter, mengeluarkan gelombang setiap beberapa detik.',
  },
  {
    id: 'pyro',
    name: 'Agni',
    glyph: 'Ag',
    hex: 0xff6a3d,
    css: '#ff6a3d',
    skillName: 'Aura Agni',
    burstName: 'Bola Api Agni',
    skillCd: 6,
    skillDesc: 'Aura api di sekitar karakter yang memberikan damage saat musuh mendekat.',
    burstDesc: 'Memanggil 3 bola api yang menembak ke musuh setiap beberapa detik hingga habis.',
  },
  {
    id: 'cryo',
    name: 'Hima',
    glyph: 'Hm',
    hex: 0xa8ecff,
    css: '#a8ecff',
    skillName: 'Semburan Hima',
    burstName: 'Kapak Hima',
    skillCd: 6,
    skillDesc: 'Menyemburkan area hima di depan, memperlambat musuh 5 detik; efek segitiga di tanah.',
    burstDesc: 'Menjatuhkan kapak besar 8 detik di field, damage berkala ke musuh di sekitar.',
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
