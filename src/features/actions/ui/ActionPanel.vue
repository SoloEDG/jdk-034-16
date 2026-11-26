<script setup lang="ts">
import { ArrowUpRight, MoveUpRight, TriangleAlert } from 'lucide-vue-next';
import type { Preview } from '../../../shared/types';
import { ForceDiagram, limbNames, limbTags } from '../../limbs';
import { failures } from '../lib/evaluate';

defineProps<{ preview: Preview | null; invalidTarget: boolean; locked: boolean }>();
defineEmits<{ execute: [] }>();

const modeNames = { push: '推', pull: '拉', idle: '—' } as const;
</script>

<template>
  <section class="console-section action-panel" aria-label="动作执行">
    <h2>动作预览</h2>
    <dl v-if="preview" class="action-data">
      <div><dt>{{ limbNames[preview.move.limb] }} → {{ preview.move.target }}</dt><dd>−{{ preview.cost }} 体力</dd></div>
      <div><dt>距离 / 可触及</dt><dd>{{ preview.distance }} / {{ preview.reach }}</dd></div>
      <div><dt>离点 / 落点余量</dt><dd>{{ preview.support.margin }} / {{ preview.landing.margin }}</dd></div>
      <div><dt>最大支点占用 ρ</dt><dd>{{ preview.support.rho?.toFixed?.(2) ?? '—' }} / {{ preview.landing.rho?.toFixed?.(2) ?? '—' }}</dd></div>
    </dl>
    <div v-else class="no-action"><MoveUpRight :size="18" />{{ invalidTarget ? '岩点已占用或与肢体不匹配' : '尚未选择岩点' }}</div>

    <template v-if="preview">
      <ForceDiagram :balance="preview.landing" title="落点力图" compact />
      <ul class="force-list" aria-label="可复现受力分配" data-testid="force-allocation">
        <li v-for="item in preview.landing.contacts" :key="item.limb ?? item.holdId">
          <span class="force-limb">{{ item.limb ? limbTags[item.limb] : '·' }}</span>
          <span class="force-mode" :data-mode="item.mode">{{ modeNames[item.mode] }}</span>
          <b>{{ item.magnitude.toFixed(1) }}</b>
          <div class="utilization"><i :style="{ width: Math.round(item.utilization * 100) + '%' }" /></div>
          <small>{{ Math.round(item.utilization * 100) }}%</small>
        </li>
      </ul>
      <p class="allocation-id" :title="preview.landing.allocationId">分配编号 {{ preview.landing.allocationId }}</p>
    </template>

    <div v-if="preview?.conflict" class="conflict-box" role="status" data-testid="conflict-direction"
      :data-direction="preview.conflict.direction">
      <TriangleAlert :size="15" />
      <div>
        <b>{{ preview.conflict.label }}</b>
        <p>{{ preview.conflict.detail }}</p>
      </div>
    </div>
    <p v-else-if="preview?.failure" class="action-warning" role="status"><TriangleAlert :size="15" /> {{ failures[preview.failure] }}</p>
    <button class="execute" :disabled="!preview || locked" @click="$emit('execute')">
      {{ preview?.failure ? '记录失败并结束' : '执行动作' }} <ArrowUpRight :size="17" />
    </button>
  </section>
</template>
