/**
 * PALIMPSEST — Generational Genealogy & Informational Inheritance Lineage SVG
 *
 * Visualizes generational turnover, learned-state resets, archive transformations,
 * and per-generation convention shifts without fabricating uncomputed values.
 */

import {
  CONDITION_SHORT_LABELS,
  type GenealogyNode,
  type SimulationSnapshot,
} from '../engine/types.ts';
import { getDiscreteColor, getSymbolGlyph, LAB_COLORS } from '../viz/palette.ts';
import { escapeHtml, safeLabel } from './safeHtml.ts';

function edgeLabel(node: GenealogyNode): string {
  if (node.transmissionType === 'founder') return 'FOUNDER';
  const base = safeLabel(CONDITION_SHORT_LABELS, node.transmissionType, 'Unknown');
  if (node.transmissionType === 'direct_state_transfer') {
    return `${base} (NO RESET)`;
  }
  if (node.archiveRecordsReceived > 0) {
    return `${base} (${node.archiveRecordsReceived}/${node.archiveRecordsOriginal})`;
  }
  return `${base} (RESET)`;
}

export function renderGenealogySVG(
  container: HTMLElement,
  snapshot: SimulationSnapshot,
  selectedGeneration: number | null,
  onSelectGeneration: (generation: number) => void,
): void {
  const nodes = snapshot.genealogy;
  if (nodes.length === 0) {
    container.innerHTML =
      '<div class="empty-panel-note">NO LINEAGE RECORDED — INITIALIZE SIMULATION</div>';
    return;
  }

  const nodeW = 166;
  const nodeH = 112;
  const gap = 132;
  const padX = 16;
  const padY = 18;
  const totalW = Math.max(540, padX * 2 + nodes.length * nodeW + Math.max(0, nodes.length - 1) * gap);
  const totalH = nodeH + padY * 2 + 12;

  const svgParts: string[] = [
    `<svg class="genealogy-svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" role="img" aria-label="Generational lineage diagram">`,
    `<defs>
      <marker id="gen-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="${LAB_COLORS.inkMuted}" />
      </marker>
    </defs>`,
  ];

  // Draw edges between generations
  for (let i = 1; i < nodes.length; i++) {
    const node = nodes[i]!;
    const x1 = padX + (i - 1) * (nodeW + gap) + nodeW;
    const x2 = padX + i * (nodeW + gap);
    const y = padY + nodeH / 2;
    const midX = (x1 + x2) / 2;

    const stroke =
      node.transmissionType === 'direct_state_transfer'
        ? LAB_COLORS.amber
        : node.transmissionType === 'authentic_archive'
          ? LAB_COLORS.teal
          : node.transmissionType === 'randomized_archive'
            ? LAB_COLORS.vermilion
            : LAB_COLORS.borderStrong;

    const dash = node.resetOccurred ? 'stroke-dasharray="4 3"' : '';
    svgParts.push(
      `<line x1="${x1}" y1="${y}" x2="${x2 - 4}" y2="${y}" stroke="${stroke}" stroke-width="1.6" ${dash} marker-end="url(#gen-arrow)" />`,
      `<text x="${midX}" y="${y - 10}" text-anchor="middle" fill="${LAB_COLORS.inkSecondary}" font-family="IBM Plex Mono, monospace" font-size="9">${escapeHtml(edgeLabel(node))}</text>`,
      `<text x="${midX}" y="${y + 14}" text-anchor="middle" fill="${LAB_COLORS.inkMuted}" font-family="IBM Plex Mono, monospace" font-size="8.5">${node.resetOccurred ? 'WEIGHTS RESET' : 'WEIGHTS COPIED'}</text>`,
    );
  }

  // Draw generation cards
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    const x = padX + i * (nodeW + gap);
    const y = padY;
    const isSelected = selectedGeneration === node.generation;
    const isCurrent = snapshot.generation === node.generation && !snapshot.isComplete;

    const borderColor = isSelected
      ? LAB_COLORS.amber
      : isCurrent
        ? LAB_COLORS.teal
        : LAB_COLORS.borderStrong;

    const accStr = node.evalAccuracy !== null ? `${(node.evalAccuracy * 100).toFixed(1)}%` : 'RUNNING';
    const nmiStr =
      node.normalizedMutualInformation !== null
        ? node.normalizedMutualInformation.toFixed(2)
        : '—';
    const compatStr =
      node.compatibilityWithPrev !== null
        ? `${(node.compatibilityWithPrev * 100).toFixed(0)}%`
        : '—';
    const driftStr =
      node.semanticDriftStep !== null ? node.semanticDriftStep.toFixed(2) : '—';

    svgParts.push(
      `<g class="genealogy-node" data-gen="${node.generation}" tabindex="0" role="button" aria-label="Inspect Generation ${node.generation}" style="cursor:pointer;">`,
      `<rect x="${x}" y="${y}" width="${nodeW}" height="${nodeH}" rx="2" fill="#1b1d20" stroke="${borderColor}" stroke-width="${isSelected ? 2 : 1.2}" />`,
      `<rect x="${x}" y="${y}" width="${nodeW}" height="22" rx="2" fill="#23262a" />`,
      `<text x="${x + 8}" y="${y + 14.5}" fill="${LAB_COLORS.inkPrimary}" font-family="IBM Plex Mono, monospace" font-size="10.5" font-weight="600">GEN ${node.generation}</text>`,
      `<text x="${x + nodeW - 8}" y="${y + 14.5}" text-anchor="end" fill="${node.evalAccuracy !== null ? LAB_COLORS.teal : LAB_COLORS.amber}" font-family="IBM Plex Mono, monospace" font-size="10">${accStr}</text>`,
      `<text x="${x + 8}" y="${y + 40}" fill="${LAB_COLORS.inkSecondary}" font-family="IBM Plex Mono, monospace" font-size="9.5">NMI: ${nmiStr}  CMP: ${compatStr}</text>`,
      `<text x="${x + 8}" y="${y + 56}" fill="${LAB_COLORS.inkSecondary}" font-family="IBM Plex Mono, monospace" font-size="9.5">DRIFT: ${driftStr}  ARCH: ${node.archiveRecordsReceived}</text>`,
    );

    // Draw modal symbol convention swatches (supports full engine range up to 8 states)
    if (node.senderModalSymbols.length > 0) {
      const count = Math.min(node.senderModalSymbols.length, 8);
      const swatchW = Math.floor((nodeW - 14) / count);
      const glyphSize = count > 6 ? 9.5 : 10.5;
      for (let s = 0; s < count; s++) {
        const sym = node.senderModalSymbols[s]!;
        const unobserved = sym < 0;
        const strokeColor = unobserved ? LAB_COLORS.borderStrong : getDiscreteColor(sym);
        const textColor = unobserved ? LAB_COLORS.inkMuted : getDiscreteColor(sym);
        const glyph = unobserved ? '—' : getSymbolGlyph(sym);
        const sx = x + 7 + s * swatchW;
        const sy = y + 72;
        svgParts.push(
          `<rect x="${sx}" y="${sy}" width="${Math.max(12, swatchW - 2)}" height="28" fill="#151917" stroke="${strokeColor}" stroke-width="1" />`,
          `<text x="${sx + Math.max(12, swatchW - 2) / 2}" y="${sy + 11}" text-anchor="middle" fill="${LAB_COLORS.inkMuted}" font-family="IBM Plex Mono, monospace" font-size="7.5">S${s}</text>`,
          `<text x="${sx + Math.max(12, swatchW - 2) / 2}" y="${sy + 23}" text-anchor="middle" fill="${textColor}" font-family="IBM Plex Mono, monospace" font-size="${glyphSize}" font-weight="600">${glyph}</text>`,
        );
      }
    } else {
      svgParts.push(
        `<text x="${x + 8}" y="${y + 88}" fill="${LAB_COLORS.inkMuted}" font-family="IBM Plex Mono, monospace" font-size="9">AWAITING FROZEN EVAL</text>`,
      );
    }

    svgParts.push('</g>');
  }

  svgParts.push('</svg>');
  container.innerHTML = svgParts.join('');

  container.querySelectorAll<SVGGElement>('.genealogy-node').forEach((el) => {
    const handle = () => {
      const g = Number(el.dataset.gen);
      if (Number.isFinite(g)) onSelectGeneration(g);
    };
    el.addEventListener('click', handle);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handle();
      }
    });
  });
}
