<template>
	<Transition name="sheet">
		<div
			v-if="modelValue"
			ref="overlayEl"
			class="sheet-overlay fixed inset-0 flex items-end"
			:class="[backdrop ? 'bg-black/40' : 'pointer-events-none', zClass]"
			:data-test="`${testPrefix}-sheet-overlay`"
			@click.self="close"
		>
			<div
				ref="sheetEl"
				class="sheet-panel w-full overflow-y-auto rounded-t-[22px] bg-white px-4"
				:class="[backdrop ? '' : 'pointer-events-auto shadow-2xl', panelClass]"
				style="padding-bottom: calc(1rem + env(safe-area-inset-bottom)); max-height: 90dvh"
				:role="role"
				:aria-labelledby="labelledby || undefined"
				:data-test="`${testPrefix}-sheet`"
			>
				<div
					class="sheet-grab flex h-7 cursor-grab items-start justify-center pt-2"
					style="touch-action: none"
					:data-test="`${testPrefix}-grab`"
					@pointerdown="onPointerDown"
				>
					<div
						class="h-1 w-10 rounded-full bg-gray-300"
						:data-test="`${testPrefix}-handle`"
					></div>
				</div>
				<slot />
			</div>
		</div>
	</Transition>
</template>

<script setup>
import { useSheetDrag } from "@/composables/useSheetDrag"
import { ref } from "vue"

// Phone bottom sheet: slides up 250 ms over a fading backdrop, slides down 180 ms,
// and closes when the grab handle is dragged down (30% of the height, or a flick).
const props = defineProps({
	modelValue: Boolean,
	testPrefix: { type: String, default: "sheet" },
	role: { type: String, default: "dialog" },
	labelledby: { type: String, default: "" },
	backdrop: { type: Boolean, default: true },
	zClass: { type: String, default: "z-[400]" },
	panelClass: { type: String, default: "" },
})
const emit = defineEmits(["update:modelValue"])

const sheetEl = ref(null)
const overlayEl = ref(null)

function close() {
	emit("update:modelValue", false)
}

const { onPointerDown } = useSheetDrag({ sheet: sheetEl, overlay: overlayEl, onClose: close })
</script>
