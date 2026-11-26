<script setup lang="ts">
import { ChevronLeft, ChevronRight, TriangleAlert, X } from 'lucide-vue-next';
import type { Attempt, MoveRecord } from '../../../shared/types';
import { ForceDiagram, limbNames } from '../../limbs';
import { failures } from '../../actions';

defineProps<{ attempt: Attempt; frame: MoveRecord; step: number }>();
defineEmits<{ jump: [index: number]; close: [] }>();
</script>

<template>
  <section class="console-section replay" aria-label="动作回看">
    <div class="section-heading"><h2>动作回看</h2>
      <button class="icon-button" aria-label="关闭回看" @click="$emit('close')"><X :size="17" /></button>
    </div>
    <div class="review-nav">
      <button class="icon-button" aria-label="上一步" :disabled="step === 0" @click="$emit('jump',step-1)"><ChevronLeft :size="17" /></button>
      <b>第 {{ step + 1 }} / {{ attempt.moves.length }} 步</b>
      <button class="icon-button" aria-label="下一步" :disabled="step === attempt.moves.length - 1" @click="$emit('jump',step+1)"><ChevronRight :size="17" /></button>
    </div>
    <dl class="action-data">
      <div><dt>{{ limbNames[frame.move.limb] }}</dt><dd>{{ frame.before[frame.move.limb] }} → {{ frame.move.target }}</dd></div>
      <div><dt>体力变化</dt><dd>{{ frame.energyBefore }} → {{ frame.energyAfter }}</dd></div>
      <div><dt>离点 / 落点余量</dt><dd>{{ frame.support.margin }} / {{ frame.landing.margin }}</dd></div>
    </dl>

    <div v-if="frame.conflict" class="conflict-box" data-testid="conflict-direction"
      :data-conflict-direction="frame.conflict.direction" :data-direction="frame.conflict.direction">
      <TriangleAlert :size="15" />
      <div><b>冲突方向：{{ frame.conflict.label }}</b><p>{{ frame.conflict.detail }}</p></div>
    </div>
    <p v-else-if="frame.failure" class="action-warning" role="status">{{ failures[frame.failure] }}</p>

    <div class="review-diagrams" aria-label="离点与落点力图" data-testid="failure-force-diagrams">
      <ForceDiagram
        :balance="frame.forceDiagrams?.departure.balance ?? frame.support"
        :title="frame.forceDiagrams?.departure.title ?? '离点力图'" compact />
      <ForceDiagram
        :balance="frame.forceDiagrams?.landing.balance ?? frame.landing"
        :title="frame.forceDiagrams?.landing.title ?? '落点力图'" compact />
    </div>
    <p class="saved-note">力图与分配编号已写入本步挑战记录。</p>
  </section>
</template>
