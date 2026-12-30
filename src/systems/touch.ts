export interface TouchHandlers {
  onLook: (dx: number, dy: number) => void;
  onAttack: () => void;
  onJump: () => void;
  onDash: () => void;
  onSprintToggle: (active: boolean) => void;
  onSkill: () => void;
  onBurst: () => void;
  onPause: () => void;
  onToggleMusic: () => void;
  onTouchMode: (active: boolean) => void;
  isPlaying: () => boolean;
}

export class TouchControls {
  moveX = 0;
  moveY = 0;
  active = false;

  private sprintToggle = false;
  private joyId: number | null = null;
  private joyCenterX = 0;
  private joyCenterY = 0;
  private joyMaxR = 44;
  private lookId: number | null = null;
  private lookX = 0;
  private lookY = 0;

  private joyZone: HTMLElement | null;
  private joyBase: HTMLElement | null;
  private joyKnob: HTMLElement | null;

  constructor(
    private canvas: HTMLCanvasElement,
    private handlers: TouchHandlers,
  ) {
    this.active = window.matchMedia?.('(hover: none) and (pointer: coarse)').matches ?? false;
    this.joyZone = document.getElementById('joyzone');
    this.joyBase = document.getElementById('joybase');
    this.joyKnob = document.getElementById('joyknob');

    this.setupDynamicDetection();
    this.setupJoystick();
    this.setupLook();
    this.setupButtons();

    window.addEventListener('blur', () => this.reset());
  }

  get sprint(): boolean {
    return this.sprintToggle;
  }

  setSprint(active: boolean): void {
    this.sprintToggle = active;
    this.handlers.onSprintToggle(this.sprintToggle);
  }

  reset(): void {
    this.resetJoystick();
    this.lookId = null;
  }

  private activateTouch(): void {
    if (!this.active) {
      this.active = true;
      this.handlers.onTouchMode(true);
    }
  }

  private setupDynamicDetection(): void {
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') {
          this.activateTouch();
        }
      },
      { passive: true },
    );
  }

  private setupJoystick(): void {
    const zone = this.joyZone;
    const base = this.joyBase;
    if (!zone || !base) return;

    zone.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this.activateTouch();
      if (!this.handlers.isPlaying() || this.joyId !== null) return;
      e.preventDefault();
      e.stopPropagation();

      this.joyId = e.pointerId;
      try {
        zone.setPointerCapture?.(e.pointerId);
      } catch {
        // abaikan jika pointer capture tidak tersedia
      }

      const rect = zone.getBoundingClientRect();
      const baseRect = base.getBoundingClientRect();
      const baseW = baseRect.width || 110;
      const baseH = baseRect.height || 110;
      const halfW = baseW * 0.5;
      const halfH = baseH * 0.5;

      const localX = Math.max(halfW, Math.min(Math.max(halfW, rect.width - halfW), e.clientX - rect.left));
      const localY = Math.max(halfH, Math.min(Math.max(halfH, rect.height - halfH), e.clientY - rect.top));

      this.joyCenterX = rect.left + localX;
      this.joyCenterY = rect.top + localY;
      this.joyMaxR = Math.max(36, Math.min(52, baseW * 0.4));

      base.style.left = `${localX}px`;
      base.style.top = `${localY}px`;
      base.style.right = 'auto';
      base.style.bottom = 'auto';
      base.style.transform = 'translate(-50%, -50%)';
      base.classList.add('active');

      this.updateJoystick(e.clientX, e.clientY);
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyId) return;
      if (!this.handlers.isPlaying()) {
        this.resetJoystick();
        return;
      }
      this.updateJoystick(e.clientX, e.clientY);
    });

    const onEnd = (e: PointerEvent): void => {
      if (e.pointerId === this.joyId) {
        this.resetJoystick();
      }
    };
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  private updateJoystick(clientX: number, clientY: number): void {
    const dx = clientX - this.joyCenterX;
    const dy = clientY - this.joyCenterY;
    const dist = Math.hypot(dx, dy);
    const maxR = this.joyMaxR;
    const clamped = Math.min(dist, maxR);
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : 0;
    const kx = nx * clamped;
    const ky = ny * clamped;

    if (this.joyKnob) {
      this.joyKnob.style.translate = `${kx}px ${ky}px`;
    }

    const norm = maxR > 0 ? clamped / maxR : 0;
    this.moveX = nx * norm;
    this.moveY = -ny * norm;
  }

  private resetJoystick(): void {
    this.joyId = null;
    this.moveX = 0;
    this.moveY = 0;
    if (this.joyBase) {
      this.joyBase.style.left = '';
      this.joyBase.style.top = '';
      this.joyBase.style.right = '';
      this.joyBase.style.bottom = '';
      this.joyBase.style.transform = '';
      this.joyBase.classList.remove('active');
    }
    if (this.joyKnob) {
      this.joyKnob.style.translate = '';
    }
  }

  private setupLook(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      this.activateTouch();
      if (!this.handlers.isPlaying()) return;
      if (this.lookId !== null || e.pointerId === this.joyId) return;
      e.preventDefault();

      this.lookId = e.pointerId;
      this.lookX = e.clientX;
      this.lookY = e.clientY;
      try {
        this.canvas.setPointerCapture?.(e.pointerId);
      } catch {
        // abaikan jika pointer capture tidak tersedia
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookId) return;
      if (!this.handlers.isPlaying()) {
        this.lookId = null;
        return;
      }
      const dx = e.clientX - this.lookX;
      const dy = e.clientY - this.lookY;
      this.lookX = e.clientX;
      this.lookY = e.clientY;
      this.handlers.onLook(dx, dy);
    });

    const onEnd = (e: PointerEvent): void => {
      if (e.pointerId === this.lookId) {
        this.lookId = null;
      }
    };
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  private bindTap(id: string, fn: () => void, requirePlaying = true): void {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this.activateTouch();
      e.preventDefault();
      e.stopPropagation();
      if (!requirePlaying || this.handlers.isPlaying()) {
        fn();
      }
    });
  }

  private setupButtons(): void {
    this.bindTap('btnAttack', () => this.handlers.onAttack());
    this.bindTap('btnJump', () => this.handlers.onJump());
    this.bindTap('btnDash', () => this.handlers.onDash());
    this.bindTap('btnSprint', () => {
      this.sprintToggle = !this.sprintToggle;
      this.handlers.onSprintToggle(this.sprintToggle);
    });
    this.bindTap('skillE', () => this.handlers.onSkill());
    this.bindTap('skillQ', () => this.handlers.onBurst());
    this.bindTap('btnPauseHud', () => this.handlers.onPause());
    this.bindTap('btnMusicHud', () => this.handlers.onToggleMusic(), false);

    const fsBtn = document.getElementById('btnFsHud');
    if (fsBtn) {
      const canFs =
        typeof document.documentElement.requestFullscreen === 'function' &&
        (document.fullscreenEnabled ?? true);
      if (!canFs) {
        fsBtn.classList.add('hidden');
      } else {
        fsBtn.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'touch') this.activateTouch();
          e.preventDefault();
          e.stopPropagation();
          try {
            if (!document.fullscreenElement) {
              const p = document.documentElement.requestFullscreen?.();
              if (p && typeof p.catch === 'function') p.catch(() => undefined);
            } else {
              const p = document.exitFullscreen?.();
              if (p && typeof p.catch === 'function') p.catch(() => undefined);
            }
          } catch {
            // abaikan jika fullscreen ditolak browser
          }
        });
      }
    }
  }
}
