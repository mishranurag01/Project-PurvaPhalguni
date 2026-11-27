import { appHref } from '../../shared/appNavigation';
import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { WebsiteSettings } from '../../types/practice';
import { Sparkles, Lock, Menu, X, Gift } from 'lucide-react';

/**
 * Return the visible text footprint as one rectangle per rendered line.
 * Range geometry follows glyph-bearing text nodes instead of the block element's
 * often much wider layout box. Adjacent inline fragments on the same visual line
 * are merged so styled words still form one coherent occupied region.
 */
function getRenderedTextLineRects(element: HTMLElement): DOMRect[] {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const fragments: DOMRect[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.textContent?.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    fragments.push(...Array.from(range.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0));
  }

  fragments.sort((a, b) => a.top - b.top || a.left - b.left);
  const lines: { top: number; bottom: number; left: number; right: number }[] = [];
  for (const fragment of fragments) {
    const line = lines.find(candidate => Math.abs(candidate.top - fragment.top) <= 3);
    if (line) {
      line.top = Math.min(line.top, fragment.top);
      line.bottom = Math.max(line.bottom, fragment.bottom);
      line.left = Math.min(line.left, fragment.left);
      line.right = Math.max(line.right, fragment.right);
    } else {
      lines.push({ top: fragment.top, bottom: fragment.bottom, left: fragment.left, right: fragment.right });
    }
  }

  return lines
    .sort((a, b) => a.top - b.top)
    .map(line => new DOMRect(line.left, line.top, line.right - line.left, line.bottom - line.top));
}

/**
 * Occupied geometry for one hero element. Text blocks and chrome-less controls
 * contribute their rendered glyph lines only: a full-width transparent button
 * (the affirmation) must not wall off the empty space beside its words, while
 * bordered CTAs and the artwork still reserve their whole box.
 */
function getObstacleRects(element: HTMLElement): DOMRect[] {
  const box = element.getBoundingClientRect();
  if (element.tagName === 'IMG' || element.tagName === 'VIDEO' || element.hasAttribute('data-hero-instrument')) {
    return [box];
  }
  const style = window.getComputedStyle(element);
  const bordered = (['Top', 'Right', 'Bottom', 'Left'] as const).some(side =>
    parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0);
  const background = style.backgroundColor;
  const filled = Boolean(background) && background !== 'transparent' && !/^rgba?\([^)]*,\s*0\)$/.test(background);
  const hasChrome = bordered || filled || (style.boxShadow !== 'none' && style.boxShadow !== '');
  const glyphLines = getRenderedTextLineRects(element);
  if (/^H[1-6]$/.test(element.tagName) || element.tagName === 'P' || (!hasChrome && glyphLines.length)) {
    return glyphLines.length ? glyphLines : [box];
  }
  return [box];
}

interface PublicHeaderProps {
  settings: WebsiteSettings;
  activeTab: 'home' | 'services' | 'about' | 'booking';
  onNavigate: (tab: 'home' | 'services' | 'about' | 'booking') => void;
  onOpenSignIn: () => void;
  onReplayIntro?: () => void;
  reducedMotion?: boolean;
  showAboutInvitation?: boolean;
}

export const PublicHeader: React.FC<PublicHeaderProps> = ({
  activeTab,
  onNavigate,
  onOpenSignIn,
  onReplayIntro,
  reducedMotion = false,
  showAboutInvitation = false
}) => {
  type NavKey = 'observatory' | 'ayurveda' | 'astrology' | 'cartomancy' | 'services' | 'about';
  type SectionKey = 'medical-astrology' | 'observatory' | 'cartomancy' | 'sixfold-journey';
  const sectionFor: Record<Exclude<NavKey, 'about'>, SectionKey> = {
    observatory: 'observatory',
    ayurveda: 'medical-astrology',
    astrology: 'observatory',
    cartomancy: 'cartomancy',
    services: 'sixfold-journey'
  };
  const [mobileOpen, setMobileOpen] = useState(false);
  const [selected, setSelected] = useState<NavKey | null>(null);
  const selectedRef = useRef<NavKey | null>(null);
  const navigationLock = useRef(0);
  const navRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  type Invitation = { targetX: number; targetY: number; textX: number; textY: number; fontSize: number; startX: number; startY: number; canvasHeight: number; mobile: boolean; bowSign: number; bowScale: number; corridor?: number };
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [heroVisible, setHeroVisible] = useState(false);
  const [atTop, setAtTop] = useState(true);
  // The invitation is a first-screen cue: any scroll — however small — hides it
  // at once, and it only returns once the page is back at the very top with the
  // hero fully on screen. A partially scrolled hero never shows it. 
  // Manual Interation twice 
      useEffect(() => {
    const syncTop = () => setAtTop(window.scrollY <= 2);
    let touchStartY = 0;

    const onWheel = (event: WheelEvent) => {
      if (event.deltaY > 0) {
        setAtTop(false);
      } else {
        syncTop();
      }
    };
    const onTouchStart = (event: TouchEvent) => {
      touchStartY = event.touches[0]?.clientY ?? 0;
    };

    const onTouchMove = (event: TouchEvent) => {
      const currentY = event.touches[0]?.clientY ?? touchStartY;
      // Finger moving up (delta > 4) means scrolling down.
      if (touchStartY - currentY > 4) {
        setAtTop(false);
      }
    };
    syncTop();
    window.addEventListener('scroll', syncTop, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', syncTop, { passive: true });
    return () => {
      window.removeEventListener('scroll', syncTop);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', syncTop);
    };
  }, 
[]);
  // A modal overlay (cookie consent, settings) floats above the hero; the
  // invitation must yield to it and come back once the overlay closes.
  const [modalOpen, setModalOpen] = useState(false);
  useEffect(() => {
    const scan = () => setModalOpen([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')]
      .some(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }));
    scan();
    const observer = new MutationObserver(scan);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    return () => observer.disconnect();
  }, []);
  // The mobile invitation is a required first-screen cue: do not gate it on an
  // IntersectionObserver callback, which can be delayed or missed on mobile browsers.
  const invitationEligible = showAboutInvitation && activeTab === 'home' && atTop && !modalOpen
    && (heroVisible || (typeof window !== 'undefined' && window.innerWidth < 1536));
  const invitationRef = useRef<Invitation | null>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const currentSelection = activeTab === 'about' ? 'about' : activeTab === 'home' ? selected : null;

  const select = (key: NavKey | null) => {
    if (selectedRef.current === key) return;
    selectedRef.current = key;
    setSelected(key);
  };

  useEffect(() => {
    if (activeTab !== 'home') return;

    const sectionIds: SectionKey[] = ['medical-astrology', 'observatory', 'cartomancy', 'sixfold-journey'];
    const cutoff = 140;
    let boundaries: { id: SectionKey; top: number }[] = [];
    let measureFrame = 0;
    let disposed = false;
    const observedSections = new Set<Element>();

    const activeSection = (): SectionKey | null => {
      const position = window.scrollY + cutoff;
      let visible: SectionKey | null = null;
      for (const boundary of boundaries) {
        if (boundary.top > position) break;
        visible = boundary.id;
      }
      return visible;
    };

    const selectSection = (section: SectionKey | null) => {
      if (section === 'observatory') {
        select(selectedRef.current === 'astrology' ? 'astrology' : 'observatory');
      } else if (section === 'medical-astrology') {
        select('ayurveda');
      } else if (section === 'cartomancy') {
        select('cartomancy');
      } else if (section === 'sixfold-journey') {
        select('services');
      } else {
        select(null);
      }
    };
    const syncSelection = () => {
      if (Date.now() < navigationLock.current) return;
      selectSection(activeSection());
    };
    const syncHashTarget = () => {
      let hash = window.location.hash.slice(1);
      try { hash = decodeURIComponent(hash); } catch { /* Keep the literal hash. */ }
      if (!sectionIds.includes(hash as SectionKey)) return;
      // App may repeat the anchor scroll when delayed homepage sections mount.
      // Keep the explicit destination selected through that initialization only.
      navigationLock.current = Date.now() + 2400;
      selectSection(hash as SectionKey);
    };

    let resizeObserver: ResizeObserver | null = null;
    const measure = () => {
      measureFrame = 0;
      boundaries = sectionIds.flatMap(id => {
        const element = document.getElementById(id);
        if (!element) return [];
        if (resizeObserver && !observedSections.has(element)) {
          observedSections.add(element);
          resizeObserver.observe(element);
        }
        return [{ id, top: element.getBoundingClientRect().top + window.scrollY }];
      }).sort((a, b) => a.top - b.top);
      syncSelection();
    };
    const scheduleMeasure = () => {
      if (disposed || measureFrame) return;
      measureFrame = window.requestAnimationFrame(measure);
    };

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleMeasure);
      if (document.body) resizeObserver.observe(document.body);
    }
    const mutationObserver = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(scheduleMeasure)
      : null;
    if (document.body) mutationObserver?.observe(document.body, { childList: true, subtree: true });

    scheduleMeasure();
    syncHashTarget();
    window.addEventListener('scroll', syncSelection, { passive: true });
    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('hashchange', syncHashTarget);
    document.fonts?.ready.then(scheduleMeasure).catch(() => {});
    return () => {
      disposed = true;
      window.cancelAnimationFrame(measureFrame);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener('scroll', syncSelection);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('hashchange', syncHashTarget);
    };
  }, [activeTab]);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const button = Array.from(nav.querySelectorAll<HTMLButtonElement>('button[data-nav]'))
        .find(element => element.dataset.nav === currentSelection);
      setPill(button ? { left: button.offsetLeft, width: button.offsetWidth } : null);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    nav.querySelectorAll('button[data-nav]').forEach(button => observer.observe(button));
    return () => observer.disconnect();
  }, [currentSelection]);

  // Visibility follows the opening hero, not the browser session. Scrolling back
  // into the first screen restores the invitation; standalone routes never show it.
  useEffect(() => {
    if (!showAboutInvitation || activeTab !== 'home') {
      setHeroVisible(false);
      return;
    }
    if (typeof IntersectionObserver === 'undefined') {
      const update = () => {
        const hero = document.getElementById('pp-hero-heading')?.closest('section');
        const headerBottom = headerRef.current?.getBoundingClientRect().bottom ?? 80;
        const rect = hero?.getBoundingClientRect();
        setHeroVisible(Boolean(rect && rect.bottom > headerBottom + 8 && rect.top < window.innerHeight - 8));
      };
      update();
      window.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', update);
      return () => {
        window.removeEventListener('scroll', update);
        window.removeEventListener('resize', update);
      };
    }
    let observer: IntersectionObserver | null = null;
    let frame = 0;
    let visibilityTimer = 0;
    const observe = () => {
      const hero = document.getElementById('pp-hero-heading')?.closest('section');
      if (!hero) { setHeroVisible(false); return; }
      observer?.disconnect();
      const headerBottom = headerRef.current?.getBoundingClientRect().bottom ?? 80;
      observer = new IntersectionObserver(([entry]) => {
        window.clearTimeout(visibilityTimer);
        if (!entry?.isIntersecting) { setHeroVisible(false); return; }
        // Let programmatic and touch scrolling settle before the pointer measures
        // its one eligible hero position.
        visibilityTimer = window.setTimeout(() => setHeroVisible(true), 120);
      }, {
        rootMargin: `-${Math.ceil(headerBottom + 24)}px 0px 0px 0px`,
        // A small positive threshold guarantees a callback when Chromium moves
        // the heading from a zero-area intersection back into the hero viewport.
        threshold: 0.01,
      });
      observer.observe(hero);
    };
    const schedule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(observe);
    };
    schedule();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, { passive: true });
    const headerObserver = typeof ResizeObserver !== 'undefined' && headerRef.current
      ? new ResizeObserver(schedule)
      : null;
    if (headerObserver && headerRef.current) headerObserver.observe(headerRef.current);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(visibilityTimer);
      observer?.disconnect();
      headerObserver?.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule);
    };
  }, [showAboutInvitation, activeTab]);

  // One flowing stroke through tangent-directed anchors. Each curved segment
  // leaves and arrives along its anchor's tangent, so every junction — including
  // where the straight arrowhead shaft hands off into the body — is continuous
  // and reads as a single hand-drawn line instead of linked straight pieces.
  const buildFlowingStroke = (
    anchors: { x: number; y: number; tx: number; ty: number }[],
    samplesPerSegment = 14
  ) => {
    const unit = (x: number, y: number) => {
      const length = Math.max(1e-6, Math.hypot(x, y));
      return { x: x / length, y: y / length };
    };
    const commands: string[] = [`M ${anchors[0].x} ${anchors[0].y}`];
    const points: { x: number; y: number }[] = [anchors[0]];
    for (let index = 0; index < anchors.length - 1; index += 1) {
      const from = anchors[index];
      const to = anchors[index + 1];
      const reach = Math.max(14, Math.hypot(to.x - from.x, to.y - from.y) / 3);
      const outTangent = unit(from.tx, from.ty);
      const inTangent = unit(to.tx, to.ty);
      const control1 = { x: from.x + outTangent.x * reach, y: from.y + outTangent.y * reach };
      const control2 = { x: to.x - inTangent.x * reach, y: to.y - inTangent.y * reach };
      commands.push(`C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${to.x} ${to.y}`);
      for (let sample = 1; sample <= samplesPerSegment; sample += 1) {
        const t = sample / samplesPerSegment;
        const inverse = 1 - t;
        points.push({
          x: inverse ** 3 * from.x + 3 * inverse ** 2 * t * control1.x + 3 * inverse * t ** 2 * control2.x + t ** 3 * to.x,
          y: inverse ** 3 * from.y + 3 * inverse ** 2 * t * control1.y + 3 * inverse * t ** 2 * control2.y + t ** 3 * to.y,
        });
      }
    }
    return { path: commands.join(' '), points };
  };

  // Reject any curve with a sharp kink or hook (max ~30° turn between samples).
  // Manual Interation
  const isSmoothCurve = (points: { x: number; y: number }[]) => {
    for (let i = 1; i < points.length - 1; i += 1) {
      const ax = points[i].x - points[i - 1].x;
      const ay = points[i].y - points[i - 1].y;
      const bx = points[i + 1].x - points[i].x;
      const by = points[i + 1].y - points[i].y;
      const la = Math.hypot(ax, ay);
      const lb = Math.hypot(bx, by);
      if (la < 1e-3 || lb < 1e-3) continue;
      const dot = (ax * bx + ay * by) / (la * lb);
      if (dot < 0.86) return false; // cos(30°) ≈ 0.866
    }
    return true;
  };

  const buildArrowRoute = (
    tipX: number,
    tipY: number,
    labelX: number,
    labelY: number,
    headLength: number,
    bowSign = 1,
    bowScale = 1
  ) => {
    const neckEndY = tipY + headLength * 2.5;
    const dx = labelX - tipX;
    const dy = labelY - neckEndY;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / distance;
    const uy = dy / distance;
    const nx = -uy * bowSign;
    const ny = ux * bowSign;
    const bow = Math.min(130, Math.max(14, distance * 0.24)) * bowScale;

    const anchors = [
      { x: tipX, y: tipY, tx: 0, ty: 1 },
      { x: tipX, y: neckEndY, tx: 0, ty: 1 },
      {
        x: tipX + ux * distance * 0.5 + nx * bow,
        y: neckEndY + uy * distance * 0.5 + ny * bow,
        tx: ux,
        ty: uy,
      },
      { x: labelX, y: labelY, tx: ux - nx * 0.25, ty: uy - ny * 0.25 },
    ];
    const stroke = buildFlowingStroke(anchors, 16);
    const { points, path } = stroke;

    let monotonic = isSmoothCurve(points);
    let furthest = Number.NEGATIVE_INFINITY;
    if (monotonic) {
      for (const point of points.slice(1)) {
        const progress = (point.x - tipX) * ux + (point.y - neckEndY) * uy;
        if (progress < furthest - 0.5) {
          monotonic = false;
          break;
        }
        furthest = Math.max(furthest, progress);
      }
    }
    return { path, points, bow, bowSign, bowScale, monotonic };
  };

  const buildArrowPath = (
    tipX: number,
    tipY: number,
    labelX: number,
    labelY: number,
    headLength: number,
    bowSign = 1,
    bowScale = 1
  ) => buildArrowRoute(tipX, tipY, labelX, labelY, headLength, bowSign, bowScale).path;

  const buildCorridorRoute = (
    tipX: number,
    tipY: number,
    labelX: number,
    labelY: number,
    headLength: number,
    laneY: number
  ) => {
    const neckEndY = tipY + headLength * 2.5;
    const dir = labelX >= tipX ? 1 : -1;
    const turnRadius = Math.min(64, Math.max(28, Math.abs(labelY - laneY) * 0.32));
    const sweepEndX = labelX - dir * turnRadius;
      const anchors = [
      { x: tipX, y: tipY, tx: 0, ty: 1 },
      { x: tipX, y: neckEndY, tx: dir * 0.65, ty: 0.75 },
      { x: (tipX + sweepEndX) / 2, y: laneY, tx: dir, ty: 0.2 },
      { x: sweepEndX, y: laneY + turnRadius * 0.4, tx: dir * 0.6, ty: 0.8 },
      { x: labelX, y: labelY, tx: 0, ty: 1 },
    ];
    const stroke = buildFlowingStroke(anchors, 16);
    const { points, path } = stroke;
    return {
      path,
      points,
      bow: 0,
      bowSign: 1 as const,
      bowScale: 0.62,
      monotonic: isSmoothCurve(points),
    };
  };


  // Measure the visible About control and place the invitation in genuinely unused hero space.
  useLayoutEffect(() => {
    if (!invitationEligible) {
      invitationRef.current = null;
      setInvitation(null);
      return;
    }
    const header = headerRef.current;
    if (!header) return;
    const hero = document.getElementById('pp-hero-heading')?.closest('section');
    let frame = 0;
    let disposed = false;
    let handwrittenFontReady = false;
    let handwrittenFontPending = false;
    const measure = () => {
      const mobile = window.innerWidth < 1536;
      const about = Array.from(header.querySelectorAll<HTMLButtonElement>(mobile ? 'button[data-menu-target]' : 'button[data-about-target]'))
        .find(button => button.getBoundingClientRect().width > 0);
      if (!about || window.innerWidth < 300 || window.innerHeight < 360 || (mobile && mobileOpen)) {
        invitationRef.current = null;
        setInvitation(null);
        return;
      }
      const headerBox = header.getBoundingClientRect();
      const aboutBox = about.getBoundingClientRect();
      // Keep both coordinate spaces explicit: collision/search geometry uses
      // viewport coordinates, while the rendered SVG is positioned inside header.
      const targetViewportX = aboutBox.left + aboutBox.width / 2;
      const targetViewportY = aboutBox.bottom - 5;
      const targetX = targetViewportX - headerBox.left;
      const targetY = targetViewportY - headerBox.top;
      const width = window.innerWidth;
      const height = window.innerHeight;
      const fontSize = width < 380 ? 22 : width < 480 ? 24 : width < 1200 ? 28 : 50;
      const labelText = mobile ? 'Read About' : 'Read me';

      // Wait for the actual handwritten face before measuring its rotated ink bounds.
      if (!handwrittenFontReady) {
        if (!handwrittenFontPending) {
          handwrittenFontPending = true;
          document.fonts.load(`${fontSize}px "Reenie Beanie"`, labelText).then(() => {
            handwrittenFontReady = true;
            if (!disposed) schedule();
          }).catch(() => {
            handwrittenFontReady = true;
            if (!disposed) schedule();
          });
        }
        return;
      }

      const probe = document.createElement('span');
      probe.textContent = labelText;
      Object.assign(probe.style, {
        position: 'fixed',
        left: '-10000px',
        top: '-10000px',
        display: 'inline-block',
        width: 'max-content',
        whiteSpace: 'nowrap',
        fontFamily: '"Reenie Beanie", cursive',
        fontSize: `${fontSize}px`,
        fontWeight: '400',
        lineHeight: '1',
        transform: 'rotate(-6deg)',
        transformOrigin: 'center',
        visibility: 'hidden',
        pointerEvents: 'none',
      });
      header.appendChild(probe);
      const labelBounds = probe.getBoundingClientRect();
      probe.remove();
      const textWidth = Math.ceil(labelBounds.width + 36);
      const textHeight = Math.ceil(labelBounds.height + 22);
      const padding = 16;
      const obstacleElements = hero ? Array.from(hero.querySelectorAll<HTMLElement>(
        'h1, h2, h3, p, button, a, input, img, video, [role="button"], [data-hero-instrument]'
      )) : [];
      const heroObstacles = obstacleElements.filter(element => {
        if (element.closest('[data-hero-instrument]')) return false;
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.top < height && rect.bottom > headerBox.bottom;
      }).flatMap(getObstacleRects);
      // The floating contact widget is fixed to the bottom-right corner and
      // lives outside the hero subtree, so the scan above never sees it.
      const obstacles = mobile
        ? [...heroObstacles, { left: width - 240, top: height - 184, right: width, bottom: height }]
        : heroObstacles;
      const protectedInstrument = hero?.querySelector('[data-hero-instrument]')?.getBoundingClientRect();
      // Search the complete portion of the hero that is currently visible,
      // excluding the sticky header and viewport edges. Coordinates stay in
      // viewport space until the final placement is converted to header space.
      const heroBox = hero?.getBoundingClientRect();
      const topLimit = Math.max(heroBox?.top ?? headerBox.bottom, headerBox.bottom + 8, 8);
      // bottomLimit is the available bottom edge; the label's height is only
      // subtracted when checking a candidate's top coordinate.
      // Reserve the bottom strip on phones for the fixed chat/help controls so
      // the invitation can never be tucked behind them.
      const bottomLimit = Math.min(heroBox?.bottom ?? height, height - (mobile ? 104 : 16));
      const headLength = mobile ? 11 : 15;
      const neckEndY = targetViewportY + headLength * 2.5;
      const searchStep = width < 480 ? 8 : mobile ? 8 : 16;
      const maxLabelY = bottomLimit - textHeight - 8;

      const labelClear = (x: number, y: number, rightPadding = padding, margin = 8) => {
        if (x < padding || x + textWidth > width - rightPadding) return false;
        if (y < topLimit + 4 || y > maxLabelY) return false;
        const left = x - margin;
        const right = x + textWidth + margin;
        const top = y - margin;
        const bottom = y + textHeight + margin;
        if (obstacles.some(o => left < o.right + margin && right > o.left - margin
          && top < o.bottom + margin && bottom > o.top - margin)) return false;
        if (protectedInstrument && left < protectedInstrument.right + 16
          && right > protectedInstrument.left - 16
          && top < protectedInstrument.bottom + 16 && bottom > protectedInstrument.top - 16) return false;
        return true;
      };

      const labelOverlap = (x: number, y: number) => {
        const left = x - 8;
        const right = x + textWidth + 8;
        const top = y - 8;
        const bottom = y + textHeight + 8;
        let area = 0;
        for (const o of obstacles) {
          const width1 = Math.min(right, o.right) - Math.max(left, o.left);
          const height1 = Math.min(bottom, o.bottom) - Math.max(top, o.top);
          if (width1 > 0 && height1 > 0) area += width1 * height1;
        }
        if (protectedInstrument) {
          const width1 = Math.min(right, protectedInstrument.right) - Math.max(left, protectedInstrument.left);
          const height1 = Math.min(bottom, protectedInstrument.bottom) - Math.max(top, protectedInstrument.top);
          if (width1 > 0 && height1 > 0) area += width1 * height1;
        }
        return area;
      };

       const wheelHitsPoint = (px: number, py: number) => {
        if (!protectedInstrument) return false;
        const cx = (protectedInstrument.left + protectedInstrument.right) / 2;
        const cy = (protectedInstrument.top + protectedInstrument.bottom) / 2;
        const rx = protectedInstrument.width * 0.46 + 10;
        const ry = protectedInstrument.height * 0.48 + 10;
        return ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 < 1;
      };

      const routeClear = (route: { points: { x: number; y: number }[] }) =>
        route.points.slice(1).every(point =>
          point.x > 6 && point.x < width - 6 && point.y > 0 && point.y < height - 6
          && !obstacles.some(o => point.x > o.left - 9 && point.x < o.right + 9
            && point.y > o.top - 9 && point.y < o.bottom + 9)
          && !wheelHitsPoint(point.x, point.y));

      // Try the widest flowing bow first and tighten it only until the gesture
      // threads the available gap. Either side of the route can bow, so the
      // curve can bend around the artwork instead of cutting across it.
      // Manual Interation
      const findRoute = (x: number, y: number, anchorRatio = 0.5) => {
        const anchor = {
          x: Math.min(x + textWidth * anchorRatio, width - 12),
          y: y - 20,
        };
        if (anchor.y < neckEndY + 12) return null;
        for (const bowScale of [0.35, 0.25, 0.45, 0.15, 0.6, 0.8, 1]) {
          for (const bowSign of [-1, 1]) {
            const route = buildArrowRoute(targetViewportX, targetViewportY, anchor.x, anchor.y, headLength, bowSign, bowScale);
            if (route.monotonic && routeClear(route)) return { anchor, route, bowSign, bowScale };
          }
        }
        // Desktop only: thread the lane under the header when the instrument
        // blocks every single-arc bow between About and the lower open space.
        if (!mobile) {
          for (const laneGap of [10, 18, 26]) {
            const laneY = neckEndY + laneGap;
            if (laneY > anchor.y - 48) continue;
            const corridor = buildCorridorRoute(targetViewportX, targetViewportY, anchor.x, anchor.y, headLength, laneY);
            if (corridor.monotonic && routeClear(corridor)) {
              return { anchor, route: corridor, bowSign: 1, bowScale: corridor.bowScale, corridor: laneY };
            }
          }
        }
        return null;
      };

      type Placement = {
        x: number; y: number; score: number;
        startX: number; startY: number; bowSign: number; bowScale: number;
        corridor?: number;
      };
      const candidates: Placement[] = [];
      let relaxed: Placement | null = null;
      const visibleHeroTop = topLimit + 8;
      const preferredTop = visibleHeroTop + Math.max(0, maxLabelY - visibleHeroTop) * 0.48;

      for (let y = topLimit + 8; y <= maxLabelY; y += searchStep) {
        for (let x = padding; x <= width - textWidth - padding; x += searchStep) {
          const route = findRoute(x, y);
          if (!route) continue;
          const distance = Math.hypot(route.anchor.x - targetViewportX, route.anchor.y - targetViewportY);
          if (distance < (width < 480 ? 48 : 90)) continue;
          const horizontalBalancePenalty = Math.abs((x + textWidth / 2) - width / 2) * 0.03;
          const lowerHeroSpacePenalty = Math.abs(y - preferredTop) * 0.85;
          // A wide clear bow reads as a drawn gesture, so it earns a small bonus.
          const curveBonus = route.bowScale * 10;
          const score = distance * 0.08 + horizontalBalancePenalty + lowerHeroSpacePenalty - curveBonus;
          const placement: Placement = {
            x, y, score, startX: route.anchor.x, startY: route.anchor.y,
            bowSign: route.bowSign, bowScale: route.bowScale,
            corridor: (route as { corridor?: number }).corridor === undefined
              ? undefined
              : (route as { corridor: number }).corridor - headerBox.top
          };
          if (labelClear(x, y)) {
            candidates.push(placement);
          } else {
            // Last-resort geometry: remember the least-crowded slot inside the
            // hero rather than ever falling back above the hero content.
            const crowding = labelOverlap(x, y) * 4 + Math.abs(y - preferredTop);
            if (!relaxed || crowding < relaxed.score) relaxed = { ...placement, score: crowding };
          }
        }
      }
      candidates.sort((a, b) => a.score - b.score);

      // On phones and tablets the strongest reading position is the open space
      // beside "Not a verdict." when the rendered line leaves a real gap and the
      // arrow can still flow. Otherwise the scored lower-hero placement wins.
      let besideHeading: Placement | null = null;
      if (mobile) {
        const verdict = hero?.querySelector<HTMLElement>('#pp-hero-heading em');
        const verdictRect = verdict?.getBoundingClientRect();
        if (verdictRect && verdictRect.width > 0 && verdictRect.bottom > topLimit) {
          const verticalOptions = Array.from({ length: 17 }, (_, index) => verdictRect.top + index * 3);
          for (const gap of [14, 24, 34]) {
            const besideX = Math.round(verdictRect.right + gap);
            if (besideX + textWidth > width - 8) continue;
            for (const rawY of verticalOptions) {
              const besideY = Math.round(rawY);
              if (besideY + textHeight > Math.min(height, bottomLimit) - 8) continue;
              if (!labelClear(besideX, besideY, 8, 4)) continue;
              // Aim the arrow at the label's right-hand side: that lane runs
              // down clear margin instead of grazing the first heading line.
              const route = findRoute(besideX, besideY, 0.85);
              if (!route || route.bowScale < 0.45) continue;
              besideHeading = {
                x: besideX, y: besideY, score: Number.NEGATIVE_INFINITY,
                startX: route.anchor.x, startY: route.anchor.y,
                bowSign: route.bowSign, bowScale: route.bowScale
              };
              break;
            }
            if (besideHeading) break;
          }
        }
      }

      // A phone must never lose this cue because the decorative collision search
      // found no perfect slot. Use a predictable, viewport-safe fallback inside the
      // hero; preserving visibility matters more than avoiding every decoration.
      const fallbackY = Math.max(
        topLimit + 24,
        Math.min(
          topLimit + Math.max(24, (bottomLimit - topLimit - textHeight) * 0.66),
          bottomLimit - textHeight - 16
        )
      );
      const fallbackX = Math.max(padding, width - textWidth - padding);
      const fallbackRoute = findRoute(fallbackX, fallbackY);
      let best: Placement | undefined;
      if (besideHeading) {
        best = besideHeading;
      } else if (candidates[0]) {
        best = candidates[0];
      } else if (relaxed) {
        best = relaxed;
      } else if (mobile) {
        best = {
          x: fallbackX,
          y: fallbackY,
          score: Number.POSITIVE_INFINITY,
          startX: fallbackRoute?.anchor.x ?? fallbackX + textWidth / 2,
          startY: fallbackRoute?.anchor.y ?? fallbackY - 20,
          bowSign: fallbackRoute?.bowSign ?? 1,
          bowScale: fallbackRoute?.bowScale ?? 0.32,
        };
      }
      if (best) {
        const next: Invitation = {
          targetX, targetY, textX: best.x - headerBox.left, textY: best.y - headerBox.top,
          fontSize, startX: best.startX - headerBox.left, startY: best.startY - headerBox.top,
          canvasHeight: Math.max(height, best.y + textHeight + 32 - headerBox.top), mobile,
          bowSign: best.bowSign, bowScale: best.bowScale, corridor: best.corridor
        };
        // Prefer an already-visible, valid position to avoid jumping as assets settle.
        const previous = invitationRef.current;
        if (previous && previous.mobile === mobile && previous.fontSize === fontSize) {
          const oldX = previous.textX + headerBox.left;
          const oldY = previous.textY + headerBox.top;
          const stillClear = (!protectedInstrument || oldX + textWidth + 16 < protectedInstrument.left
            || oldX - 16 > protectedInstrument.right || oldY + textHeight + 16 < protectedInstrument.top
            || oldY - 16 > protectedInstrument.bottom)
            && oldX >= padding && oldX + textWidth <= width - padding
            && oldY >= topLimit - 8 && oldY + textHeight <= bottomLimit + 8
            && !obstacles.some(o => oldX - 8 < o.right + 8 && oldX + textWidth + 8 > o.left - 8
              && oldY - 8 < o.bottom + 8 && oldY + textHeight + 8 > o.top - 8);
          if (stillClear) {
            // Hold the settled placement unless the freshly measured best slot
            // is clearly elsewhere at the top of the page (e.g. after fonts and
            // artwork settle). While scrolling the label never chases content.
            const settledLayoutUnchanged = Math.abs(oldY - best.y) <= 24 && Math.abs(oldX - best.x) <= 40;
            if (settledLayoutUnchanged || window.scrollY >= 4) {
              const stable = { ...previous, targetX, targetY };
              invitationRef.current = stable;
              setInvitation(current => current && Object.keys(stable).every(key =>
                current[key as keyof Invitation] === stable[key as keyof Invitation]) ? current : stable);
              return;
            }
          }
        }
        invitationRef.current = next;
        setInvitation(next);
      } else {
        // Keep the last placement only while it remains inside the visible hero
        // and clear of every measured obstacle and the protected zodiac artwork.
        const previous = invitationRef.current;
        if (previous && previous.mobile === mobile && previous.fontSize === fontSize) {
          const oldX = previous.textX + headerBox.left;
          const oldY = previous.textY + headerBox.top;
          const previousRoute = previous.corridor === undefined
            ? buildArrowRoute(
              targetViewportX, targetViewportY,
              previous.startX + headerBox.left, previous.startY + headerBox.top,
              mobile ? 11 : 15, previous.bowSign, previous.bowScale
            )
            : buildCorridorRoute(
              targetViewportX, targetViewportY,
              previous.startX + headerBox.left, previous.startY + headerBox.top,
              mobile ? 11 : 15, previous.corridor + headerBox.top
            );
          const previousPathClear = previousRoute.points.slice(1).every(point =>
            !obstacles.some(o => point.x > o.left - 9 && point.x < o.right + 9
              && point.y > o.top - 9 && point.y < o.bottom + 9)
            && !(protectedInstrument && point.x > protectedInstrument.left - 14
              && point.x < protectedInstrument.right + 14
              && point.y > protectedInstrument.top - 14 && point.y < protectedInstrument.bottom + 14)
          );
          const previousClear = previousPathClear
            && oldX >= padding && oldX + textWidth <= width - padding
            && oldY >= topLimit && oldY + textHeight <= bottomLimit
            && !obstacles.some(o => oldX - 8 < o.right + 8 && oldX + textWidth + 8 > o.left - 8
              && oldY - 8 < o.bottom + 8 && oldY + textHeight + 8 > o.top - 8)
            && (!protectedInstrument || oldX + textWidth + 16 < protectedInstrument.left
              || oldX - 16 > protectedInstrument.right || oldY + textHeight + 16 < protectedInstrument.top
              || oldY - 16 > protectedInstrument.bottom);
          if (previousClear) return;
        }
        invitationRef.current = null;
        setInvitation(null);
      }
    };
    const schedule = () => {
      if (disposed) return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('load', schedule);
    document.fonts?.ready.then(schedule).catch(() => {});
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    if (observer) {
      observer.observe(header);
      header.querySelectorAll('button[data-about-target], button[data-menu-target]').forEach(button => observer.observe(button));
      const hero = document.getElementById('pp-hero-heading')?.closest('section');
      if (hero) observer.observe(hero);
      const instrument = document.querySelector('[data-hero-instrument]');
      if (instrument) observer.observe(instrument);
    }
    const mutationObserver = hero && typeof MutationObserver !== 'undefined'
      ? new MutationObserver(schedule)
      : null;
    if (mutationObserver && hero) mutationObserver.observe(hero, { childList: true, subtree: true, characterData: true });
    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('load', schedule);
    };
  }, [invitationEligible, mobileOpen]);

  const scrollToSection = (key: Exclude<NavKey, 'about'>) => {
    const sectionId = sectionFor[key];
    // A standalone policy/dosha route has no homepage sections to scroll to.
    // Navigate to the homepage anchor instead of silently doing nothing.
    if (window.location.pathname !== appHref('/')) {
      window.location.assign(appHref('/#' + sectionId));
      return;
    }
    select(key);
    // Prevent scrollspy from treating intermediate sections as the destination.
    navigationLock.current = Date.now() + (reducedMotion ? 300 : 1400);
    if (activeTab !== 'home') onNavigate('home');
    let attempts = 0;
    const findTarget = () => {
      const target = document.getElementById(sectionId);
      if (target) {
        target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
      } else if (++attempts < 120) {
        window.requestAnimationFrame(findTarget);
      }
    };
    window.requestAnimationFrame(findTarget);
    setMobileOpen(false);
  };

  useEffect(() => {
    const handleFooterNavigation = (event: Event) => {
      const detail = (event as CustomEvent<{ sectionId: SectionKey; link?: 'observatory' | 'astrology' }>).detail;
      if (!detail) return;
      const key: Exclude<NavKey, 'about'> = detail.sectionId === 'medical-astrology'
        ? 'ayurveda' : detail.sectionId === 'sixfold-journey' ? 'services' : detail.sectionId === 'cartomancy'
          ? 'cartomancy' : detail.link === 'astrology' ? 'astrology' : 'observatory';
      select(key);
      navigationLock.current = Date.now() + (reducedMotion ? 300 : 1400);
    };
    window.addEventListener('pf-section-navigation', handleFooterNavigation);
    return () => window.removeEventListener('pf-section-navigation', handleFooterNavigation);
  }, [reducedMotion]);

  const openAbout = () => {
    select('about');
    setMobileOpen(false);
    onNavigate('about');
  };

  return (
    <>
      <style>{`@font-face { font-family: "Reenie Beanie"; src: url("/fonts/ReenieBeanie.ttf") format("truetype"); font-style: normal; font-weight: 400; font-display: swap; }`}</style>
      <style>{`@keyframes pf-readme-rock { 0%, 100% { transform: rotate(-9deg); } 50% { transform: rotate(-3deg); } } .pf-readme-rock { transform-origin: center center; animation: pf-readme-rock 3.4s ease-in-out infinite; } @media (prefers-reduced-motion: reduce) { .pf-readme-rock { animation: none; transform: rotate(-6deg); } } @keyframes pf-mobile-about-pulse { 0%, 38%, 100% { opacity: 1; } 48%, 63% { opacity: .35; } } .pf-mobile-about-pulse { display: inline-block; animation: pf-mobile-about-pulse 3.8s ease-in-out infinite; } @media (prefers-reduced-motion: reduce) { .pf-mobile-about-pulse { animation: none; } } @keyframes pf-readme-ink { 0%, 12% { stroke-dashoffset: -87; opacity: 0; } 16% { opacity: .85; } 48% { stroke-dashoffset: 0; opacity: .85; } 55%, 100% { stroke-dashoffset: 13; opacity: 0; } } @keyframes pf-readme-sparkle { 0%, 46%, 60%, 100% { opacity: 0; transform: scale(.6); } 51%, 55% { opacity: .9; transform: scale(1); } } @keyframes pf-readme-sparkle-ring { 0%, 46%, 61%, 100% { opacity: 0; transform: scale(.5); } 51% { opacity: .55; transform: scale(1); } 59% { opacity: 0; transform: scale(1.55); } }`}</style>
    <header ref={headerRef} className="sticky top-[32px] z-40 w-full bg-[#FAF8F5]">
      {invitationEligible && invitation && (
        <div aria-hidden="true" className="pointer-events-none absolute left-0 top-0 z-50 h-0 w-full overflow-visible">
          <svg className="absolute left-0 top-0 w-full overflow-visible" style={{ height: invitation.canvasHeight }} aria-hidden="true">
            {(() => {
              const { startX, startY, targetX, targetY } = invitation;
              const headLength = invitation.mobile ? 11 : 15;
              const curve = invitation.corridor === undefined
                ? buildArrowPath(targetX, targetY, startX, startY, headLength, invitation.bowSign, invitation.bowScale)
                : buildCorridorRoute(targetX, targetY, startX, startY, headLength, invitation.corridor).path;
              const wingSize = headLength;
              const left = { x: targetX - wingSize * .62, y: targetY + wingSize };
              const right = { x: targetX + wingSize * .62, y: targetY + wingSize };
              return (
                <>
                  <path d={curve} fill="none" stroke="#D9A87B" strokeWidth={invitation.mobile ? 1.8 : 3} strokeLinecap="round" strokeLinejoin="round" />
                  {!reducedMotion && (
                    <path d={curve} fill="none" stroke="#FFF0C8" strokeWidth={invitation.mobile ? 2.4 : 3.8} strokeLinecap="round" pathLength={100} strokeDasharray="13 100"
                      style={{ filter: 'drop-shadow(0 0 4px rgba(255,220,143,.75))', animation: 'pf-readme-ink 7s ease-in-out infinite' }} />
                  )}
                  <path d={`M ${left.x} ${left.y} L ${targetX} ${targetY} L ${right.x} ${right.y}`}
                    fill="none" stroke="#D9A87B" strokeWidth={invitation.mobile ? 1.8 : 2.8} strokeLinecap="round" strokeLinejoin="round" />
                  {!reducedMotion && (
                    <g transform={`translate(${targetX} ${targetY})`}>
                      <circle r="8" fill="none" stroke="#F4D6A7" strokeWidth="1.1" style={{ transformOrigin: 'center', animation: 'pf-readme-sparkle-ring 7s ease-out infinite' }} />
                      <path d="M0 -10 Q1 -2 8 0 Q1 1 0 10 Q-1 1 -8 0 Q-1 -1 0 -10 Z" fill="#FFE4A4" style={{ transformOrigin: 'center', animation: 'pf-readme-sparkle 7s ease-in-out infinite' }} />
                    </g>
                  )}
                </>
              );
            })()}
          </svg>
          <span className={`absolute whitespace-nowrap font-normal leading-none text-[#F4D6A7] drop-shadow-[0_2px_6px_rgba(0,0,0,.9)] ${reducedMotion ? "-rotate-6" : "pf-readme-rock"}`}
            style={{ left: invitation.textX, top: invitation.textY, fontSize: invitation.fontSize, fontFamily: '"Reenie Beanie", cursive' }}>{invitation.mobile ? "Read About" : "Read me"}</span>
        </div>
      )}
      <div className="w-full mx-auto px-5 sm:px-7 lg:px-9 2xl:px-12 h-20 flex items-center justify-between gap-3 xl:gap-6">
        {/* Left: EXACT BRAND NAME — PURVAPHALGUNI */}
        <button
          type="button"
          onClick={() => {
            select(null);
            onNavigate('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="cursor-pointer select-none group flex shrink-0 items-center gap-3 transition-transform duration-300 active:scale-95"
          aria-label="PURVAPHALGUNI Medical Astrology & Cartomancy — Home"
        >
          {/* Subtle Astronomical Lens Emblem */}
          <div className="w-9 h-9 rounded-xl bg-white border border-[#E8E2D8] group-hover:border-[#C59B4B] flex items-center justify-center transition-all duration-300 shadow-2xs group-hover:scale-105">
            <svg
              className="w-4.5 h-4.5 text-[#7A5B20] transition-transform duration-500 group-hover:rotate-45"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="12" cy="12" r="9" stroke="#E8E2D8" />
              <polygon points="12,3 21,12 12,21 3,12" stroke="#C59B4B" fill="rgba(197, 155, 75, 0.15)" />
              <circle cx="12" cy="12" r="2" fill="#0F172A" />
            </svg>
          </div>

          <div>
            <span
              className="font-serif text-xl max-[360px]:text-base sm:text-2xl font-light max-[360px]:tracking-[0.1em] tracking-[0.16em] sm:tracking-[0.2em] text-[#0F172A] block leading-none group-hover:text-[#7A5B20] transition-colors duration-200"
              style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
            >
              PURVAPHALGUNI
            </span>
            <span className="text-[9px] max-[360px]:text-[7px] uppercase tracking-[0.24em] max-[360px]:tracking-[0.18em] text-[#78716C] mt-1 block font-mono">
              Medical Astrology &amp; Cartomancy
            </span>
          </div>
        </button>

        {/* Desktop primary navigation */}
        <nav ref={navRef} aria-label="Primary navigation" className="public-header-nav relative hidden 2xl:flex flex-1 min-w-0 items-center justify-end gap-1 xl:gap-2 2xl:gap-3 rounded-2xl p-1 text-[15px] tracking-normal font-medium text-[#526071]">
          <span aria-hidden="true" className={`pointer-events-none absolute top-1 bottom-1 rounded-xl border border-[#C59B4B]/70 bg-[#FAF3E3] shadow-sm ${reducedMotion ? '' : 'transition-[left,width,opacity] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]'}`} style={{ left: pill?.left ?? 0, width: pill?.width ?? 0, opacity: pill ? 1 : 0 }} />
          <button
            data-nav="observatory"
            onClick={() => scrollToSection('observatory')}
            className={`relative z-10 whitespace-nowrap px-2.5 xl:px-3.5 py-2 rounded-xl transition-colors duration-200 cursor-pointer ${
              currentSelection === 'observatory'
                ? 'text-[#0F172A] font-bold'
                : 'hover:text-[#0F172A]'
            }`}
          >
            Observatory
          </button>

          <button
            data-nav="ayurveda"
            onClick={() => scrollToSection('ayurveda')}
            className={`relative z-10 whitespace-nowrap px-2.5 xl:px-3.5 py-2 rounded-xl transition-colors duration-200 cursor-pointer ${
              currentSelection === 'ayurveda'
                ? 'text-[#0F172A] font-bold'
                : 'hover:text-[#0F172A]'
            }`}
          >
            Ayurveda
          </button>

          <button
            data-nav="astrology"
            onClick={() => scrollToSection('astrology')}
            className={`relative z-10 whitespace-nowrap px-2.5 xl:px-3.5 py-2 rounded-xl transition-colors duration-200 cursor-pointer ${
              currentSelection === 'astrology'
                ? 'text-[#0F172A] font-bold'
                : 'hover:text-[#0F172A]'
            }`}
          >
            Astrology
          </button>

          <button
            data-nav="cartomancy"
            onClick={() => scrollToSection('cartomancy')}
            className={`relative z-10 whitespace-nowrap px-2.5 xl:px-3.5 py-2 rounded-xl transition-colors duration-200 cursor-pointer ${
              currentSelection === 'cartomancy'
                ? 'text-[#0F172A] font-bold'
                : 'hover:text-[#0F172A]'
            }`}
          >
            Cartomancy
          </button>

          <button
            data-nav="services"
            onClick={() => scrollToSection('services')}
            className={`relative z-10 whitespace-nowrap px-2.5 xl:px-3.5 py-2 rounded-xl transition-colors duration-200 cursor-pointer ${
              currentSelection === 'services'
                ? 'text-[#0F172A] font-bold'
                : 'hover:text-[#0F172A]'
            }`}
          >
            Services
          </button>

          <button
            data-about-target
            data-nav="about"
            onClick={openAbout}
            className={`relative z-10 whitespace-nowrap px-2.5 xl:px-3.5 py-2 rounded-xl transition-colors duration-200 cursor-pointer ${
              currentSelection === 'about'
                ? 'text-[#0F172A] font-bold'
                : 'hover:text-[#0F172A]'
            }`}
          >
            About
          </button>
        </nav>

        {/* Right: Actions */}
        <div className="public-header-actions hidden sm:flex shrink-0 items-center gap-2 xl:gap-3">
          {/* Replay Cinematic Ignition Button */}
          {onReplayIntro && (
            <button
              onClick={onReplayIntro}
              className="text-[11px] uppercase tracking-wider text-[#78716C] hover:text-[#7A5B20] px-2.5 py-1.5 rounded-lg hover:bg-white transition-all flex items-center gap-1.5 cursor-pointer"
              title="Experience Celestial Ignition again"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#7A5B20]" />
              <span className="hidden xl:inline">Ignition</span>
            </button>
          )}

          <a href={appHref('/wishlist')} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#D9A87B]/70 bg-[#FAF3E3] px-4 py-2 text-sm font-semibold text-[#7A5B20] transition-colors hover:bg-[#F4E3C4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5B20]" aria-label="Founder's Wishlist"><Gift className="h-4 w-4" aria-hidden="true" /><span>Wishlist</span></a>

          {/* Discreet Sign In Action */}
          <button
            onClick={onOpenSignIn}
            className="min-h-10 px-4 py-2 rounded-xl border border-[#E8E2D8] bg-white text-sm font-medium text-[#526071] hover:text-[#0F172A] hover:border-[#C59B4B] hover:scale-105 active:scale-95 flex items-center gap-1.5 transition-all duration-200 shadow-2xs cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5 text-[#7A5B20]" />
            <span>Sign In</span>
          </button>


        </div>

        {/* Mobile menu trigger */}
        <button
          data-menu-target
          onClick={() => setMobileOpen(!mobileOpen)}
          className="public-header-menu-toggle 2xl:hidden p-2 rounded-xl border border-[#E8E2D8] bg-white text-[#0F172A] cursor-pointer"
          aria-label="Toggle navigation menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Menu Dropdown */}
      {mobileOpen && (
        <div className="public-header-mobile-menu 2xl:hidden bg-white border-b border-[#E8E2D8] p-5 space-y-3 animate-fade-in-up">
          <button
            onClick={() => scrollToSection('observatory')}
            className="block w-full text-left py-2 text-sm text-[#0F172A] font-medium"
          >
            Observatory
          </button>
          <button
            onClick={() => scrollToSection('ayurveda')}
            className="block w-full text-left py-2 text-sm text-[#0F172A] font-medium"
          >
            Ayurveda
          </button>
          <button
            onClick={() => scrollToSection('astrology')}
            className="block w-full text-left py-2 text-sm text-[#0F172A] font-medium"
          >
            Astrology
          </button>
          <button
            onClick={() => scrollToSection('cartomancy')}
            className="block w-full text-left py-2 text-sm text-[#0F172A] font-medium"
          >
            Cartomancy
          </button>
          <button
            onClick={() => scrollToSection('services')}
            className="block w-full text-left py-2 text-sm text-[#0F172A] font-medium"
          >
            Services
          </button>
          <button
            onClick={openAbout}
            className="block w-full text-left py-2 text-sm font-semibold text-[#7A5B20] rounded-lg focus-visible:outline-2 focus-visible:outline-[#C59B4B]"
          >
            <span className={reducedMotion ? '' : 'pf-mobile-about-pulse'}>Read About <span className="ml-1 text-[10px] uppercase tracking-wider">New</span></span>
          </button>

          <a href={appHref('/wishlist')} onClick={() => setMobileOpen(false)} className="flex w-full items-center gap-2 rounded-lg border border-[#D9A87B]/50 bg-[#FAF3E3] px-3 py-3 text-sm font-semibold text-[#7A5B20] focus-visible:outline-2 focus-visible:outline-[#7A5B20]"><Gift className="h-4 w-4" aria-hidden="true" /> Founder's Wishlist</a>

          <div className="pt-3 border-t border-[#E8E2D8] space-y-2">
            <button
              onClick={() => {
                onOpenSignIn();
                setMobileOpen(false);
              }}
              className="w-full py-2.5 text-center text-xs font-medium bg-[#FAF8F5] border border-[#E8E2D8] rounded-xl text-[#0F172A] flex items-center justify-center gap-2 hover:border-[#C59B4B]"
            >
              <Lock className="w-3.5 h-3.5 text-[#7A5B20]" />
              <span>Sign In</span>
            </button>

            {onReplayIntro && (
              <button
                onClick={() => {
                  onReplayIntro();
                  setMobileOpen(false);
                }}
                className="w-full py-2 text-center text-[11px] uppercase tracking-wider text-[#78716C] hover:text-[#7A5B20] flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#7A5B20]" />
                <span>Replay Celestial Ignition</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
    </>
  );
};
