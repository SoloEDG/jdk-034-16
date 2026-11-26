<script setup lang="ts">
import { Gauge } from 'lucide-vue-next';
import type { Move, MoveAdvice } from '../../../shared/types';

defineProps<{ advice: MoveAdvice[]; disabled?: boolean }>();
defineEmits<{ choose: [move: Move] }>();
</script>

<template>
  <section class="console-section advisor" aria-label="后续移动余量比较" data-testid="move-advisor">
    <h2><Gauge :size="16" /> 下一步余量比较</h2>
    <p class="advisor-hint">同一姿态的力分配由约束求解固定；数值越高，完成该移动后越接近各支点上限的余量越大。</p>
    <div v-if="advice.length" class="advice-list">
      <button v-for="item in advice" :key="item.move.limb + '-' + item.move.target" type="button"
        class="advice-button" :disabled="disabled"
        :title="`离点余量 ${item.supportMargin} / 落点余量 ${item.landingMargin}，消耗 ${item.cost}`"
        @click="$emit('choose', item.move)">
        <span class="advice-name">{{ item.label }}</span>
        <b :class="{ low: item.margin < 1.2 }">{{ item.margin.toFixed(1) }}</b>
        <small>−{{ item.cost }} 体</small>
      </button>
    </div>
    <p v-else class="advisor-empty">当前没有可同时满足触及、方向受力和体力的后续动作。</p>
  </section>
</template>
