import { LORE } from '../loreCopy';
import { ELEMENTS } from '../../core/config';
import { KOTA_ANGIN } from '../../world/cities/kotaAngin';
import type { Player } from '../../entities/player';
import type { EnemyManager } from '../../entities/enemies';
import type { Net } from '../../network/net';
import type { UI } from '../ui';
import type { World } from '../../world/world';
import type { SFX } from '../../systems/audio';
import type { ClassicalMusic } from '../../systems/music';
import { clearSave } from '../../save/save';
import type { ProgressionManager } from '../../systems/progression';

export interface PranaMenuContext {
  player: Player;
  enemies: EnemyManager;
  net: Net;
  ui: UI;
  world: World;
  sfx: SFX;
  music: ClassicalMusic;
  progression?: ProgressionManager;
  onPause: () => void;
  onResume: () => void;
  onQuitToTitle: () => void;
}

const TABS = [
  { id: 'status', label: LORE.menu.status },
  { id: 'saptarasa', label: LORE.menu.saptarasa },
  { id: 'map', label: LORE.menu.map },
  { id: 'mp', label: LORE.menu.multiplayer },
  { id: 'archive', label: LORE.menu.archive },
  { id: 'settings', label: LORE.menu.settings },
] as const;

export class PranaMenu {
  private root: HTMLDivElement;
  private drawer: HTMLDivElement;
  private drawerBody: HTMLDivElement;
  private branches: HTMLDivElement;
  private activeTab = 'status';
  private openState = false;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(private ctx: PranaMenuContext) {
    this.root = document.createElement('div');
    this.root.className = 'prana-overlay hidden';

    const node = document.createElement('div');
    node.className = 'prana-node';
    node.textContent = 'Prana Core';
    node.addEventListener('click', () => this.toggleDrawer());

    this.branches = document.createElement('div');
    this.branches.className = 'prana-branches';

    for (const t of TABS) {
      const b = document.createElement('button');
      b.className = 'prana-branch';
      b.dataset.tab = t.id;
      b.textContent = t.label;
      b.addEventListener('click', () => this.setTab(t.id));
      this.branches.appendChild(b);
    }

    this.drawer = document.createElement('div');
    this.drawer.className = 'prana-drawer hidden';
    const header = document.createElement('div');
    header.className = 'prana-drawer-header';
    header.innerHTML = `<strong>${LORE.title}</strong>`;
    this.drawerBody = document.createElement('div');
    this.drawerBody.className = 'prana-drawer-body';
    this.drawer.appendChild(header);
    this.drawer.appendChild(this.drawerBody);

    const actions = document.createElement('div');
    actions.className = 'prana-actions';
    const resume = document.createElement('button');
    resume.className = 'prana-btn';
    resume.textContent = LORE.menu.resume;
    resume.addEventListener('click', () => this.close());
    const quit = document.createElement('button');
    quit.className = 'prana-btn danger';
    quit.textContent = LORE.menu.quit;
    quit.addEventListener('click', () => {
      if (confirm('Kembali ke layar judul? Progres terakhir sudah disimpan.')) {
        this.ctx.onQuitToTitle();
      }
    });
    actions.appendChild(resume);
    actions.appendChild(quit);

    this.root.appendChild(node);
    this.root.appendChild(this.branches);
    this.root.appendChild(this.drawer);
    this.root.appendChild(actions);

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });

    document.body.appendChild(this.root);
    this.setTab(this.activeTab);
  }

  isOpen(): boolean {
    return this.openState;
  }

  toggle(): void {
    if (this.openState) this.close();
    else this.open();
  }

  open(): void {
    if (this.openState) return;
    this.openState = true;
    try { this.ctx.onPause(); } catch (err) { console.error("PranaMenu onPause failed", err); }
    this.root.classList.remove('hidden');
    this.drawer.classList.remove('hidden');
    try { this.refresh(); } catch (err) { console.error("PranaMenu refresh failed", err); }
    this.attachKeys();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.root.classList.add('hidden');
    this.detachKeys();
    try { this.ctx.onResume(); } catch (err) { console.error("PranaMenu onResume failed", err); }
  }

  private toggleDrawer(): void {
    this.drawer.classList.toggle('hidden');
  }

  private attachKeys(): void {
    this.keyHandler = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.close();
        return;
      }
      const tabs = Array.from(this.branches.querySelectorAll('.prana-branch')) as HTMLButtonElement[];
      const idx = tabs.findIndex((b) => b.classList.contains('active'));
      if (e.code === 'ArrowDown') {
        e.preventDefault();
        const next = tabs[(idx + 1) % tabs.length];
        next?.click();
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
        prev?.click();
      } else if (e.code === 'Enter') {
        e.preventDefault();
        tabs[idx]?.click();
      }
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  private detachKeys(): void {
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
  }

  private setTab(id: string): void {
    this.activeTab = id;
    this.branches.querySelectorAll('.prana-branch').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.tab === id);
    });
    this.drawer.classList.remove('hidden');
    this.refresh();
  }

  private refresh(): void {
    switch (this.activeTab) {
      case 'status':
        this.renderStatus();
        break;
      case 'saptarasa':
        this.renderSaptarasa();
        break;
      case 'map':
        this.renderMap();
        break;
      case 'mp':
        this.renderMp();
        break;
      case 'archive':
        this.renderArchive();
        break;
      case 'settings':
        this.renderSettings();
        break;
    }
  }

  private renderStatus(): void {
    const p = this.ctx.player;
    const snap = p.attunement.snapshot();
    const gema = p.attunement.gemaActive() ? 'Aktif' : 'Tidak';
    const retak = p.attunement.retakActive() ? 'Aktif' : 'Tidak';
    const shardLines = Object.entries(snap.shards)
      .map(([k, v]) => `<div class="prana-row"><span>${k}</span><span>${v}</span></div>`)
      .join('');
    const prog = this.ctx.progression;
    const progRows = prog
      ? `
      <div class="prana-row"><span>Level</span><span>Lv. ${prog.level} (${prog.xp}/${prog.xpToNext()} XP)</span></div>
      <div class="prana-row"><span>Senjata</span><span>Tingkat ${prog.weaponTier} (+${Math.round((prog.getAtkMult() - 1) * 100)}% ATK)</span></div>
      <div class="prana-row"><span>Ramuan Prana</span><span>${prog.potions}</span></div>`
      : '';
    this.drawerBody.innerHTML = `
      <h3>${LORE.menu.status}</h3>
      ${progRows}
      <div class="prana-row"><span>Elemen aktif</span><span>${p.element}</span></div>
      <div class="prana-row"><span>HP</span><span>${Math.round(p.hp)} / ${p.maxHp}</span></div>
      <div class="prana-row"><span>Energi</span><span>${Math.round(p.energy)}</span></div>
      <div class="prana-row"><span>Rupie</span><span>${p.rupie}</span></div>
      <div class="prana-row"><span>Gema Selaras</span><span>${gema}</span></div>
      <div class="prana-row"><span>Retak Harmoni</span><span>${retak}</span></div>
      <h4>Cakra Shard</h4>
      ${shardLines}
    `;
  }

  private renderSaptarasa(): void {
    const skillLines = ELEMENTS.map(
      (d) => `<div class="prana-row"><span>${d.name}</span><span>${d.skillName} (E) / ${d.burstName} (Q)</span></div>`,
    ).join('');
    const reactionLines = Object.values(LORE.reactions)
      .map((n) => `<div class="prana-row"><span>${n}</span></div>`)
      .join('');
    this.drawerBody.innerHTML = `
      <h3>${LORE.menu.saptarasa}</h3>
      <h4>Skill & Burst</h4>
      ${skillLines}
      <h4>Kodeks Reaksi</h4>
      ${reactionLines}
      <h4>Matriks Benih Vana</h4>
      <div class="prana-row"><span>Benih matang berubah tier saat burst Kanopi Wanua.</span></div>
    `;
  }

  private renderMap(): void {
    const landmarkLines = KOTA_ANGIN.landmarks
      .map((l) => `<div class="prana-row"><span>${l.name}</span><span>${l.kind}</span></div>`)
      .join('');
    const regionLines = Object.entries(LORE.regions)
      .map(([k, v]) => `<div class="prana-row"><span>${k}</span><span>${v}</span></div>`)
      .join('');
    this.drawerBody.innerHTML = `
      <h3>${LORE.menu.map}</h3>
      <div class="prana-row"><span>Lokasi aktif</span><span>${KOTA_ANGIN.name} (${KOTA_ANGIN.region})</span></div>
      <h4>Landmark Kota Angin</h4>
      ${landmarkLines}
      <h4>Wilayah Saptarasa</h4>
      ${regionLines}
    `;
  }

  private renderMp(): void {
    const net = this.ctx.net;
    const latencyLabel = net.latencyMs !== null ? `${net.latencyMs} ms` : 'Tidak tersedia';
    this.drawerBody.innerHTML = `
      <h3>${LORE.menu.multiplayer}</h3>
      <div class="prana-row"><span>Status</span><span>${net.connected ? 'Terhubung' : 'Offline'}</span></div>
      <div class="prana-row"><span>ID</span><span>${net.id}</span></div>
      <div class="prana-row"><span>Latency</span><span>${latencyLabel}</span></div>
      <div class="prana-actions">
        <button class="prana-btn" id="pranaCopyLink">Salin tautan room</button>
        <button class="prana-btn danger" id="pranaLeaveRoom">Keluar room</button>
      </div>
    `;
    this.drawerBody.querySelector('#pranaCopyLink')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        this.ctx.ui.toast('Tautan disalin.');
      } catch {
        this.ctx.ui.toast('Gagal menyalin tautan.');
      }
    });
    this.drawerBody.querySelector('#pranaLeaveRoom')?.addEventListener('click', () => {
      net.stop();
      this.ctx.ui.toast('Keluar room.');
    });
  }

  private renderArchive(): void {
    this.drawerBody.innerHTML = `
      <h3>${LORE.menu.archive}</h3>
      <div class="prana-row"><span>Auto-save</span><span>Aktif (tiap jeda)</span></div>
      <div class="prana-actions">
        <button class="prana-btn" id="pranaSaveNow">Simpan sekarang</button>
        <button class="prana-btn" id="pranaClearSave">Hapus simpanan</button>
      </div>
    `;
    this.drawerBody.querySelector('#pranaSaveNow')?.addEventListener('click', () => {
      this.ctx.ui.toast('Simpan diminta (gunakan jeda untuk auto-save).');
    });
    this.drawerBody.querySelector('#pranaClearSave')?.addEventListener('click', () => {
      if (confirm('Hapus simpanan?')) {
        clearSave();
        this.ctx.ui.toast('Simpanan dihapus.');
      }
    });
  }

  private renderSettings(): void {
    const vol = Math.round(this.ctx.music.volume * 100);
    this.drawerBody.innerHTML = `
      <h3>${LORE.menu.settings}</h3>
      <div class="prana-row"><span>Volume musik</span><input id="pranaVol" type="range" min="0" max="100" value="${vol}" /></div>
      <div class="prana-row"><span>Sensitivitas kamera</span><span>Tersimpan (default)</span></div>
      <div class="prana-row"><span>Kualitas render</span><span>Low-poly / bayangan aktif</span></div>
      <div class="prana-row"><span>Keybind ESC</span><span>Buka/tutup menu</span></div>
      <div class="prana-row"><span>ENABLE_SAPTARASA_ENGINE</span><span>true (compile-time)</span></div>
    `;
    const volInput = this.drawerBody.querySelector('#pranaVol') as HTMLInputElement | null;
    volInput?.addEventListener('input', () => {
      const v = Number(volInput.value) / 100;
      this.ctx.music.setVolume(v);
    });
  }
}
