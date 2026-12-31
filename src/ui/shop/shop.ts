import { CLOAK_CATALOG, SHOP_POTION, WEAPON_UPGRADE_COSTS, type ProgressionManager } from '../../systems/progression';

export interface ShopContext {
  progression: ProgressionManager;
  getRupie: () => number;
  spendRupie: (cost: number) => void;
  onCloakChange: (hex: number | null) => void;
  onStatsChange: () => void;
  toast: (msg: string) => void;
  onOpen: () => void;
  onClose: () => void;
}

export class ShopModal {
  private root: HTMLDivElement;
  private card: HTMLDivElement;
  private openState = false;

  constructor(private ctx: ShopContext) {
    this.root = document.createElement('div');
    this.root.id = 'shopModal';
    this.root.className = 'hidden';
    this.card = document.createElement('div');
    this.card.className = 'shop-card';
    this.root.appendChild(this.card);
    document.getElementById('ui')?.appendChild(this.root);

    this.root.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      if (ev.target === this.root) this.close();
    });
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    if (this.openState) return;
    this.openState = true;
    this.render();
    this.root.classList.remove('hidden');
    this.ctx.onOpen();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.root.classList.add('hidden');
    this.ctx.onClose();
  }

  private render(): void {
    const p = this.ctx.progression;
    const rupie = this.ctx.getRupie();
    const atkPct = Math.round((p.getAtkMult() - 1) * 100);
    const nextCost = p.nextWeaponCost();
    const maxTier = WEAPON_UPGRADE_COSTS.length;

    const cloakRows = CLOAK_CATALOG.map((c) => {
      const owned = p.ownedCloaks.includes(c.id);
      const equipped = (c.id === 'default' && p.equippedCloak === null) || p.equippedCloak === c.id;
      const disabled = !owned && rupie < c.cost;
      const label = equipped ? 'Dipakai' : owned ? 'Pakai' : `${c.cost} R`;
      return `
        <div class="shop-item">
          <div class="shop-item-info">
            <div class="shop-item-title">
              <span class="shop-swatch" style="background:${c.css}"></span>
              <span>${c.name}</span>
            </div>
            <div class="shop-item-desc">${c.desc}</div>
          </div>
          <button type="button" class="shop-btn${equipped ? ' equipped' : ''}" data-cloak="${c.id}" ${disabled || equipped ? 'disabled' : ''}>${label}</button>
        </div>
      `;
    }).join('');

    this.card.innerHTML = `
      <div class="shop-head">
        <div>
          <h2>Kios Pasar Angin</h2>
          <div class="shop-sub">Pedagang Sari · Tukar Rupie dengan perlengkapan</div>
        </div>
        <button type="button" class="shop-close" id="shopClose" aria-label="Tutup">✕</button>
      </div>
      <div class="shop-stats">
        <div class="shop-stat"><span>Rupie</span><b>${rupie} R</b></div>
        <div class="shop-stat"><span>Level</span><b>Lv. ${p.level}</b></div>
        <div class="shop-stat"><span>Bonus ATK</span><b>+${atkPct}%</b></div>
      </div>

      <div class="shop-section">
        <h3>Perbekalan &amp; Tempa</h3>
        <div class="shop-item">
          <div class="shop-item-info">
            <div class="shop-item-title">Ramuan Prana (+${SHOP_POTION.healAmount} HP)</div>
            <div class="shop-item-desc">Dimiliki: ${p.potions}/${SHOP_POTION.maxPotions} · Tekan H untuk minum</div>
          </div>
          <button type="button" class="shop-btn" id="shopBuyPotion" ${rupie < SHOP_POTION.cost || p.potions >= SHOP_POTION.maxPotions ? 'disabled' : ''}>${SHOP_POTION.cost} R</button>
        </div>
        <div class="shop-item">
          <div class="shop-item-info">
            <div class="shop-item-title">Tempa Senjata (Tingkat ${p.weaponTier}/${maxTier})</div>
            <div class="shop-item-desc">+14% ATK permanen setiap tingkat</div>
          </div>
          <button type="button" class="shop-btn" id="shopUpgradeWep" ${nextCost === null || rupie < nextCost ? 'disabled' : ''}>${nextCost === null ? 'Maks' : `${nextCost} R`}</button>
        </div>
      </div>

      <div class="shop-section">
        <h3>Kosmetik Jubah</h3>
        ${cloakRows}
      </div>
    `;

    this.card.querySelector('#shopClose')?.addEventListener('click', () => this.close());

    this.card.querySelector('#shopBuyPotion')?.addEventListener('click', () => {
      const res = p.buyPotion(this.ctx.getRupie());
      if (res.ok) {
        this.ctx.spendRupie(res.cost);
        this.ctx.onStatsChange();
      }
      this.ctx.toast(res.msg);
      this.render();
    });

    this.card.querySelector('#shopUpgradeWep')?.addEventListener('click', () => {
      const res = p.buyWeaponUpgrade(this.ctx.getRupie());
      if (res.ok) {
        this.ctx.spendRupie(res.cost);
        this.ctx.onStatsChange();
      }
      this.ctx.toast(res.msg);
      this.render();
    });

    this.card.querySelectorAll<HTMLButtonElement>('[data-cloak]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.cloak || 'default';
        const res = p.buyOrEquipCloak(id, this.ctx.getRupie());
        if (res.ok) {
          if (res.cost > 0) this.ctx.spendRupie(res.cost);
          this.ctx.onCloakChange(p.getCloakHex());
          this.ctx.onStatsChange();
        }
        this.ctx.toast(res.msg);
        this.render();
      });
    });
  }
}
