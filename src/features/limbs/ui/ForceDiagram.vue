<script setup lang="ts">
import { computed } from 'vue';
import type { Balance, ForceAllocation, Point } from '../../../shared/types';
import { limbTags } from '../lib/support';

const props = withDefaults(defineProps<{ balance: Balance; title?: string; compact?: boolean }>(), {
  title: '',
  compact: false,
});

const FORCE_SCALE = 17;

interface ArrowShape {
  allocation: ForceAllocation;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  head: string;
  labelX: number;
  labelY: number;
  width: number;
  color: string;
}

function headPoints(x1: number, y1: number, x2: number, y2: number, size = 8) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const left = { x: x2 - size * Math.cos(angle - Math.PI / 6), y: y2 - size * Math.sin(angle - Math.PI / 6) };
  const right = { x: x2 - size * Math.cos(angle + Math.PI / 6), y: y2 - size * Math.sin(angle + Math.PI / 6) };
  return `${x2},${y2} ${left.x},${left.y} ${right.x},${right.y}`;
}

const arrows = computed<ArrowShape[]>(() => (props.balance.contacts ?? []).map(allocation => {
  const x2 = allocation.x + allocation.fx * FORCE_SCALE;
  const y2 = allocation.y + allocation.fy * FORCE_SCALE;
  const color = allocation.released || allocation.mode === 'idle'
    ? '#8b9b91'
    : allocation.mode === 'push' ? '#7dd3fc' : '#fdd264';
  const midX = (allocation.x + x2) / 2;
  const midY = (allocation.y + y2) / 2;
  return {
    allocation,
    x1: allocation.x,
    y1: allocation.y,
    x2,
    y2,
    head: headPoints(allocation.x, allocation.y, x2, y2),
    labelX: midX,
    labelY: midY - 5,
    width: Math.max(2, 2 + allocation.magnitude * 1.1),
    color,
  };
}).filter(arrow => arrow.allocation.magnitude > 0.04 || arrow.allocation.released));

const bounds = computed(() => {
  const center = props.balance.center ?? { x: 0, y: 0 };
  const points: Point[] = [center];
  for (const item of props.balance.contacts ?? []) {
    points.push({ x: item.x, y: item.y });
    points.push({ x: item.x + item.fx * FORCE_SCALE, y: item.y + item.fy * FORCE_SCALE });
  }
  if (props.balance.load) points.push({ x: center.x + props.balance.load.x * FORCE_SCALE, y: center.y + props.balance.load.y * FORCE_SCALE });
  const xs = points.map(point => point.x);
  const ys = points.map(point => point.y);
  const minX = Math.min(...xs) - 34;
  const maxX = Math.max(...xs) + 34;
  const minY = Math.min(...ys) - 30;
  const maxY = Math.max(...ys) + 34;
  return { minX, minY, width: Math.max(120, maxX - minX), height: Math.max(120, maxY - minY) };
});

const viewBox = computed(() => `${bounds.value.minX} ${bounds.value.minY} ${bounds.value.width} ${bounds.value.height}`);
const loadEnd = computed(() => {
  const center = props.balance.center ?? { x: 0, y: 0 };
  const load = props.balance.load ?? { x: 0, y: 3 };
  return { x: center.x + load.x * FORCE_SCALE, y: center.y + load.y * FORCE_SCALE };
});
const hasVectors = computed(() => Array.isArray(props.balance.contacts) && props.balance.contacts.length > 0);
const residualMagnitude = computed(() => {
  const residual = props.balance.residual ?? { x: 0, y: 0 };
  return Math.hypot(residual.x, residual.y);
});
const torqueResidualMagnitude = computed(() => Math.abs(props.balance.torqueResidual ?? 0));
</script>

<template>
  <figure class="force-diagram" :class="{ compact }" :data-feasible="balance.feasible" data-testid="force-diagram">
    <figcaption v-if="title">{{ title }}</figcaption>
    <svg v-if="hasVectors" :viewBox="viewBox" role="img" :aria-label="title + '力图'">
      <g class="radius-lines">
        <line v-for="item in balance.contacts" :key="'r-' + (item.limb ?? item.holdId)"
          :x1="balance.center.x" :y1="balance.center.y" :x2="item.x" :y2="item.y"
          :class="['radius-line', { released: item.released }]" />
      </g>
      <line :x1="balance.center.x" :y1="balance.center.y" :x2="loadEnd.x" :y2="loadEnd.y" class="load-arrow" />
      <polygon :points="headPoints(balance.center.x, balance.center.y, loadEnd.x, loadEnd.y, 7)" class="load-head" />
      <g v-for="arrow in arrows" :key="'f-' + (arrow.allocation.limb ?? arrow.allocation.holdId)">
        <line :x1="arrow.x1" :y1="arrow.y1" :x2="arrow.x2" :y2="arrow.y2"
          :stroke="arrow.color" :stroke-width="arrow.width" stroke-linecap="round" />
        <polygon :points="arrow.head" :fill="arrow.color" />
      </g>
      <g v-for="item in balance.contacts" :key="'p-' + (item.limb ?? item.holdId)">
        <circle :cx="item.x" :cy="item.y" :r="item.released ? 5 : 6.5"
          :class="['diagram-hold', { released: item.released, conflict: balance.conflict && !balance.feasible }]" />
        <text :x="item.x + 9" :y="item.y - 8" class="diagram-tag">
          {{ item.limb ? limbTags[item.limb] : '?' }} {{ item.magnitude ? item.magnitude.toFixed(1) : '' }}
        </text>
      </g>
      <circle :cx="balance.center.x" :cy="balance.center.y" r="10" class="diagram-body" />
      <text :x="balance.center.x" :y="balance.center.y + 3.5" text-anchor="middle" class="diagram-body-text">身</text>
    </svg>
    <div v-else class="diagram-fallback">旧记录未保存完整受力向量，余量 {{ balance.margin }}</div>
    <div class="diagram-meta">
      <span title="合力残差">合力 {{ residualMagnitude.toFixed(2) }}</span>
      <span title="围绕身体的力矩残差">力矩 {{ torqueResidualMagnitude.toFixed(1) }}</span>
      <span>ρ {{ balance.rho != null ? Number(balance.rho).toFixed(2) : '—' }}</span>
      <span :class="{ bad: !balance.feasible }">{{ balance.feasible ? '平衡可行' : (balance.conflict?.label ?? '失衡') }}</span>
    </div>
  </figure>
</template>
