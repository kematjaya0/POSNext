<template>
	<nav :aria-label="__('Langkah tutup shift')" class="sm:overflow-x-auto" data-test="shift-steps">
		<ol ref="daftar" class="m-0 flex list-none gap-1 p-0 sm:grid sm:min-w-[560px] sm:grid-cols-[repeat(var(--n),minmax(0,1fr))]" :style="{ '--n': steps.length }">
			<li v-for="(step, i) in steps" :key="step.key" class="flex" :class="i === current ? 'min-w-0 flex-1' : 'shrink-0 sm:shrink'">
				<button
					type="button"
					:aria-label="step.label" :aria-current="i === current ? 'step' : 'false'"
					:disabled="i > maxStep"
					:title="i > maxStep ? __('Selesaikan langkah sebelumnya dengan tombol Lanjut') : ''"
					:data-test="`step-${i}`"
					class="langkah flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg px-2.5 py-2 text-start focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#DC4C31] disabled:cursor-not-allowed"
					:class="[stateClass(i), i === current ? 'justify-start' : '', i === 0 ? 'sm:rounded-s-[10px] sm:pl-4' : 'sm:pl-[30px]', 'sm:min-h-[60px] sm:justify-start sm:gap-2.5 sm:rounded-none sm:py-2 sm:pr-[26px]']"
					:style="{ '--clip': clip(i) }"
					@click="emit('pilih', i)"
				>
					<span
						class="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-[13px] font-bold"
						:class="i < current ? 'bg-[#DC4C31] text-white' : i === current ? 'bg-white text-[#DC4C31]' : 'bg-white text-[#4B5661]'"
					>
						<FeatherIcon v-if="i < current" name="check" class="h-3.5 w-3.5" />
						<template v-else>{{ i + 1 }}</template>
					</span>
					<span class="min-w-0 flex-col leading-tight" :class="i === current ? 'flex' : 'hidden sm:flex'">
						<span class="text-sm font-bold">{{ step.label }}</span>
						<span v-if="step.sub" class="hidden truncate text-xs opacity-85 sm:block">{{ step.sub }}</span>
					</span>
				</button>
			</li>
		</ol>
	</nav>
</template>

<script setup>
import { FeatherIcon } from "frappe-ui";
import { nextTick, ref, watch } from "vue";

const props = defineProps({
	steps: { type: Array, required: true },
	current: { type: Number, required: true },
	maxStep: { type: Number, required: true },
});
const emit = defineEmits(["pilih"]);

// Di HP bilah ini bisa digeser; tab yang aktif selalu dibawa ke tengah layar.
const daftar = ref(null);
watch(
	() => props.current,
	async () => {
		await nextTick();
		daftar.value
			?.querySelector('[aria-current="step"]')
			?.scrollIntoView?.({ inline: "center", block: "nearest" });
	},
	{ immediate: true }
);

function stateClass(i) {
	if (i === props.current) return "bg-[#DC4C31] text-white";
	if (i < props.current) return "bg-[#FBE3DC] text-[#7A2A17]";
	return "bg-[#EEF0F3] text-[#4B5661]";
}

function clip(i) {
	const last = i === props.steps.length - 1;
	const kanan = last ? "100% 0, 100% 100%" : "calc(100% - 18px) 0, 100% 50%, calc(100% - 18px) 100%";
	const kiri = i === 0 ? "0 100%, 0 0" : "0 100%, 18px 50%, 0 0";
	return `polygon(${kanan}, ${kiri})`;
}
</script>

<style scoped>
/* HP: kotak bulat bersudut; layar lebar: panah (clip-path) */
@media (min-width: 640px) {
	.langkah {
		clip-path: var(--clip);
	}
}
</style>
