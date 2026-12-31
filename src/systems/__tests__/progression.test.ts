import { describe, it, expect } from 'vitest';
import { ProgressionManager, SHOP_POTION, WEAPON_UPGRADE_COSTS, CLOAK_CATALOG } from '../progression';
import { CONFIG } from '../../core/config';

describe('ProgressionManager', () => {
  it('starts at level 1 with default stats and backward-compatible hydrate(undefined)', () => {
    const p = new ProgressionManager();
    p.hydrate(undefined);
    expect(p.level).toBe(1);
    expect(p.xp).toBe(0);
    expect(p.potions).toBe(2);
    expect(p.weaponTier).toBe(0);
    expect(p.getMaxHp()).toBe(CONFIG.maxHp);
    expect(p.getAtkMult()).toBe(1);
    expect(p.getCloakHex()).toBeNull();
  });

  it('levels up on XP gain and scales maxHp and atkMult', () => {
    const p = new ProgressionManager();
    const first = p.addXp(50);
    expect(first.leveledUp).toBe(false);
    expect(p.level).toBe(1);

    const second = p.addXp(60);
    expect(second.leveledUp).toBe(true);
    expect(p.level).toBe(2);
    expect(p.getMaxHp()).toBe(CONFIG.maxHp + 80);
    expect(p.getAtkMult()).toBeCloseTo(1.08, 5);
  });

  it('handles potion purchase and consumption', () => {
    const p = new ProgressionManager();
    expect(p.usePotion()).toBe(SHOP_POTION.healAmount);
    expect(p.potions).toBe(1);
    expect(p.buyPotion(10).ok).toBe(false);
    const bought = p.buyPotion(100);
    expect(bought.ok).toBe(true);
    expect(bought.cost).toBe(SHOP_POTION.cost);
    expect(p.potions).toBe(2);
  });

  it('upgrades weapon tier up to max', () => {
    const p = new ProgressionManager();
    for (let i = 0; i < WEAPON_UPGRADE_COSTS.length; i++) {
      const res = p.buyWeaponUpgrade(1000);
      expect(res.ok).toBe(true);
      expect(res.cost).toBe(WEAPON_UPGRADE_COSTS[i]);
    }
    expect(p.weaponTier).toBe(WEAPON_UPGRADE_COSTS.length);
    expect(p.buyWeaponUpgrade(1000).ok).toBe(false);
    expect(p.getAtkMult()).toBeCloseTo(1 + WEAPON_UPGRADE_COSTS.length * 0.14, 5);
  });

  it('buys, equips, serializes, and hydrates cloaks', () => {
    const p = new ProgressionManager();
    const cloak = CLOAK_CATALOG.find((c) => c.id === 'crimson')!;
    const res = p.buyOrEquipCloak(cloak.id, 500);
    expect(res.ok).toBe(true);
    expect(res.cost).toBe(cloak.cost);
    expect(p.getCloakHex()).toBe(cloak.hex);

    const p2 = new ProgressionManager();
    p2.hydrate(p.serialize());
    expect(p2.equippedCloak).toBe(cloak.id);
    expect(p2.getCloakHex()).toBe(cloak.hex);
  });
});
