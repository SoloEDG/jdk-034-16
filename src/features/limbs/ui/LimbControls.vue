<script setup lang="ts">
import type { Contacts, Limb, MoveAdvice } from '../../../shared/types';
import { limbNames, limbs, limbTags } from '../lib/support';

defineProps<{
  selected: Limb;
  contacts: Contacts;
  locked: boolean;
  best?: Partial<Record<Limb, MoveAdvice | null>>;
}>();
defineEmits<{ choose: [limb: Limb] }>();
</script>

<template>
  <section class="console-section" aria-label="肢体落点">
    <h2>肢体落点 / 最佳余量</h2>
    <div class="limb-grid">
      <button v-for="limb in limbs" :key="limb" class="limb-button"
        :class="{selected: selected === limb}" :disabled="locked" :aria-pressed="selected === limb"
        :aria-label="limbNames[limb]" @click="$emit('choose',limb)">
        <small>{{ limbTags[limb] }}</small><b>{{ limbNames[limb] }}</b>
        <span>{{ contacts[limb] }}</span>
        <em v-if="best?.[limb]" :class="{ low: (best[limb]?.margin ?? 0) < 1.2 }"
          :title="`最佳落点 ${best[limb]?.move.target}，消耗 ${best[limb]?.cost}`">
          {{ best[limb]?.margin.toFixed(1) }}
        </em>
        <em v-else class="none">—</em>
      </button>
    </div>
  </section>
</template>
