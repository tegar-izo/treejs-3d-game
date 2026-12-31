import { CONFIG } from '../core/config';
import type { EnemyType } from '../entities/enemies';

export interface SavedProgression {
  level: number;
  xp: number;
  potions: number;
  weaponTier: number;
  ownedCloaks: string[];
  equippedCloak: string | null;
}

export interface CloakDef {
  id: string;
  name: string;
  cost: number;
  hex: number | null; // null = ikuti warna elemen aktif
  css: string;
  desc: string;
}

export const CLOAK_CATALOG: CloakDef[] = [
  { id: 'default', name: 'Elemen Aktif', cost: 0, hex: null, css: '#5fe0c0', desc: 'Menyesuaikan elemen aktif' },
  { id: 'crimson', name: 'Jubah Bara', cost: 120, hex: 0xc93b3b, css: '#c93b3b', desc: 'Merah menyala seperti api senja' },
  { id: 'midnight', name: 'Jubah Malam', cost: 180, hex: 0x26325b, css: '#4860a8', desc: 'Biru tua berwibawa' },
  { id: 'emerald', name: 'Jubah Rimba', cost: 150, hex: 0x2e8b57, css: '#3cb371', desc: 'Hijau zamrud hutan lebat' },
  { id: 'gold', name: 'Jubah Agung', cost: 300, hex: 0xd4a024, css: '#e8b93e', desc: 'Emas kerajaan Pulau Angin' },
];

export const SHOP_POTION = {
  cost: 40,
  healAmount: 400,
  maxPotions: 15,
};

export const WEAPON_UPGRADE_COSTS = [80, 140, 220, 320, 450] as const;

export const ENEMY_XP: Record<EnemyType, number> = {
  slime: 25,
  goblin: 40,
  wolf: 55,
  mage: 60,
  boss: 250,
};

export const QUEST_XP = 80;

export interface ShopResult {
  ok: boolean;
  cost: number;
  msg: string;
}

export class ProgressionManager {
  level = 1;
  xp = 0;
  potions = 2;
  weaponTier = 0;
  ownedCloaks: string[] = ['default'];
  equippedCloak: string | null = null;

  xpToNext(): number {
    return 100 + (this.level - 1) * 60;
  }

  getMaxHp(): number {
    return CONFIG.maxHp + (this.level - 1) * 80;
  }

  getAtkMult(): number {
    return 1 + (this.level - 1) * 0.08 + this.weaponTier * 0.14;
  }

  getCloakHex(): number | null {
    if (!this.equippedCloak) return null;
    const c = CLOAK_CATALOG.find((x) => x.id === this.equippedCloak);
    return c ? c.hex : null;
  }

  addXp(amount: number): { leveledUp: boolean; newLevel: number } {
    if (!(amount > 0)) return { leveledUp: false, newLevel: this.level };
    this.xp += Math.round(amount);
    let leveledUp = false;
    while (this.xp >= this.xpToNext() && this.level < 50) {
      this.xp -= this.xpToNext();
      this.level++;
      leveledUp = true;
    }
    return { leveledUp, newLevel: this.level };
  }

  usePotion(): number {
    if (this.potions <= 0) return 0;
    this.potions--;
    return SHOP_POTION.healAmount;
  }

  buyPotion(rupie: number): ShopResult {
    if (this.potions >= SHOP_POTION.maxPotions) {
      return { ok: false, cost: 0, msg: 'Tas ramuan sudah penuh.' };
    }
    if (rupie < SHOP_POTION.cost) {
      return { ok: false, cost: 0, msg: `Rupie tidak cukup (butuh ${SHOP_POTION.cost} R).` };
    }
    this.potions++;
    return { ok: true, cost: SHOP_POTION.cost, msg: `Ramuan Prana dibeli (+1).` };
  }

  nextWeaponCost(): number | null {
    if (this.weaponTier >= WEAPON_UPGRADE_COSTS.length) return null;
    return WEAPON_UPGRADE_COSTS[this.weaponTier];
  }

  buyWeaponUpgrade(rupie: number): ShopResult {
    const cost = this.nextWeaponCost();
    if (cost === null) {
      return { ok: false, cost: 0, msg: 'Senjata sudah mencapai tingkat maksimal.' };
    }
    if (rupie < cost) {
      return { ok: false, cost: 0, msg: `Rupie tidak cukup (butuh ${cost} R).` };
    }
    this.weaponTier++;
    return { ok: true, cost, msg: `Senjata ditempa ke Tingkat ${this.weaponTier}!` };
  }

  buyOrEquipCloak(id: string, rupie: number): ShopResult {
    const def = CLOAK_CATALOG.find((c) => c.id === id);
    if (!def) return { ok: false, cost: 0, msg: 'Jubah tidak ditemukan.' };
    const owned = this.ownedCloaks.includes(def.id);
    if (owned) {
      this.equippedCloak = def.id === 'default' ? null : def.id;
      return { ok: true, cost: 0, msg: `Memakai ${def.name}.` };
    }
    if (rupie < def.cost) {
      return { ok: false, cost: 0, msg: `Rupie tidak cukup (butuh ${def.cost} R).` };
    }
    this.ownedCloaks.push(def.id);
    this.equippedCloak = def.id === 'default' ? null : def.id;
    return { ok: true, cost: def.cost, msg: `${def.name} dibeli dan dipakai!` };
  }

  serialize(): SavedProgression {
    return {
      level: this.level,
      xp: this.xp,
      potions: this.potions,
      weaponTier: this.weaponTier,
      ownedCloaks: [...this.ownedCloaks],
      equippedCloak: this.equippedCloak,
    };
  }

  hydrate(saved?: SavedProgression): void {
    if (!saved) {
      this.level = 1;
      this.xp = 0;
      this.potions = 2;
      this.weaponTier = 0;
      this.ownedCloaks = ['default'];
      this.equippedCloak = null;
      return;
    }
    this.level = Number.isFinite(saved.level) ? Math.max(1, Math.min(50, Math.floor(saved.level))) : 1;
    this.xp = Number.isFinite(saved.xp) ? Math.max(0, Math.floor(saved.xp)) : 0;
    this.potions = Number.isFinite(saved.potions)
      ? Math.max(0, Math.min(SHOP_POTION.maxPotions, Math.floor(saved.potions)))
      : 2;
    this.weaponTier = Number.isFinite(saved.weaponTier)
      ? Math.max(0, Math.min(WEAPON_UPGRADE_COSTS.length, Math.floor(saved.weaponTier)))
      : 0;
    const rawCloaks = Array.isArray(saved.ownedCloaks) ? saved.ownedCloaks : ['default'];
    this.ownedCloaks = rawCloaks.includes('default') ? [...new Set(rawCloaks)] : ['default', ...new Set(rawCloaks)];
    this.equippedCloak =
      saved.equippedCloak && this.ownedCloaks.includes(saved.equippedCloak) && saved.equippedCloak !== 'default'
        ? saved.equippedCloak
        : null;
  }
}
