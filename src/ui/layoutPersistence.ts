/**
 * PALIMPSEST — Resizable & Collapsible Panel Layout Persistence
 *
 * Manages independent left/right panel widths, collapsed states (localStorage),
 * pointer drag resizing, keyboard separator resizing, and responsive mobile drawers.
 */

const STORAGE_KEY = 'palimpsest.layout.v1';

export interface LayoutState {
  leftWidth: number;
  rightWidth: number;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
}

const DEFAULT_LAYOUT: LayoutState = {
  leftWidth: 240,
  rightWidth: 300,
  leftCollapsed: false,
  rightCollapsed: false,
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(v)));
}

function loadLayout(): LayoutState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LAYOUT };
    const parsed = JSON.parse(raw) as Partial<LayoutState>;
    return {
      leftWidth: clamp(parsed.leftWidth ?? DEFAULT_LAYOUT.leftWidth, 180, 380),
      rightWidth: clamp(parsed.rightWidth ?? DEFAULT_LAYOUT.rightWidth, 240, 460),
      leftCollapsed: Boolean(parsed.leftCollapsed),
      rightCollapsed: Boolean(parsed.rightCollapsed),
    };
  } catch {
    return { ...DEFAULT_LAYOUT };
  }
}

function saveLayout(state: LayoutState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
}

export class LayoutController {
  private state: LayoutState;
  private readonly appEl: HTMLElement;
  private readonly leftHandle: HTMLElement;
  private readonly rightHandle: HTMLElement;
  private readonly backdrop: HTMLElement;
  private readonly onLayoutChange: () => void;

  constructor(params: {
    appEl: HTMLElement;
    leftHandle: HTMLElement;
    rightHandle: HTMLElement;
    backdrop: HTMLElement;
    onLayoutChange: () => void;
  }) {
    this.appEl = params.appEl;
    this.leftHandle = params.leftHandle;
    this.rightHandle = params.rightHandle;
    this.backdrop = params.backdrop;
    this.onLayoutChange = params.onLayoutChange;
    this.state = loadLayout();

    this.apply();
    this.bindResizeHandles();
    this.backdrop.addEventListener('click', () => this.closeMobileDrawers());
  }

  public isMobileViewport(): boolean {
    return window.innerWidth <= 1024;
  }

  public getState(): Readonly<LayoutState> {
    return this.state;
  }

  public toggleLeft(): void {
    if (this.isMobileViewport()) {
      const opening = !this.appEl.classList.contains('mobile-left-open');
      this.appEl.classList.remove('mobile-right-open');
      this.appEl.classList.toggle('mobile-left-open', opening);
      this.backdrop.hidden = !opening;
      return;
    }
    this.state.leftCollapsed = !this.state.leftCollapsed;
    saveLayout(this.state);
    this.apply();
  }

  public toggleRight(): void {
    if (this.isMobileViewport()) {
      const opening = !this.appEl.classList.contains('mobile-right-open');
      this.appEl.classList.remove('mobile-left-open');
      this.appEl.classList.toggle('mobile-right-open', opening);
      this.backdrop.hidden = !opening;
      return;
    }
    this.state.rightCollapsed = !this.state.rightCollapsed;
    saveLayout(this.state);
    this.apply();
  }

  public ensureRightOpen(): void {
    if (this.isMobileViewport()) {
      this.appEl.classList.remove('mobile-left-open');
      this.appEl.classList.add('mobile-right-open');
      this.backdrop.hidden = false;
      return;
    }
    if (this.state.rightCollapsed) {
      this.state.rightCollapsed = false;
      saveLayout(this.state);
      this.apply();
    }
  }

  public closeMobileDrawers(): void {
    this.appEl.classList.remove('mobile-left-open', 'mobile-right-open');
    this.backdrop.hidden = true;
  }

  public reset(): void {
    this.state = { ...DEFAULT_LAYOUT };
    saveLayout(this.state);
    this.closeMobileDrawers();
    this.apply();
  }

  private apply(): void {
    for (const [handle, value, min, max] of [
      [this.leftHandle, this.state.leftWidth, 180, 380],
      [this.rightHandle, this.state.rightWidth, 240, 460],
    ] as const) {
      handle.setAttribute('aria-valuenow', String(value));
      handle.setAttribute('aria-valuemin', String(min));
      handle.setAttribute('aria-valuemax', String(max));
      handle.setAttribute('aria-valuetext', value + ' pixels');
    }
    this.appEl.style.setProperty(
      '--left-w',
      this.state.leftCollapsed ? '56px' : `${this.state.leftWidth}px`,
    );
    this.appEl.style.setProperty(
      '--right-w',
      this.state.rightCollapsed ? '0px' : `${this.state.rightWidth}px`,
    );
    this.appEl.classList.toggle('left-collapsed', this.state.leftCollapsed);
    this.appEl.classList.toggle('right-collapsed', this.state.rightCollapsed);
    this.onLayoutChange();
  }

  private bindResizeHandles(): void {
    const startDrag = (side: 'left' | 'right', handle: HTMLElement, e: PointerEvent) => {
      e.preventDefault();
      handle.classList.add('dragging');
      handle.setPointerCapture(e.pointerId);

      const onMove = (ev: PointerEvent) => {
        if (side === 'left') {
          this.state.leftWidth = clamp(ev.clientX, 180, 380);
          this.state.leftCollapsed = false;
        } else {
          this.state.rightWidth = clamp(window.innerWidth - ev.clientX, 240, 460);
          this.state.rightCollapsed = false;
        }
        this.apply();
      };

      const onUp = () => {
        handle.classList.remove('dragging');
        saveLayout(this.state);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    this.leftHandle.addEventListener('pointerdown', (e) => startDrag('left', this.leftHandle, e));
    this.rightHandle.addEventListener('pointerdown', (e) =>
      startDrag('right', this.rightHandle, e),
    );

    // Keyboard resize accessibility on separators
    this.leftHandle.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        this.state.leftWidth = clamp(
          this.state.leftWidth + (e.key === 'ArrowRight' ? 16 : -16),
          180,
          380,
        );
        saveLayout(this.state);
        this.apply();
      }
    });

    this.rightHandle.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        this.state.rightWidth = clamp(
          this.state.rightWidth + (e.key === 'ArrowLeft' ? 16 : -16),
          240,
          460,
        );
        saveLayout(this.state);
        this.apply();
      }
    });
  }
}
