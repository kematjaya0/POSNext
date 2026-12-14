<template>
	<div class="flex flex-col gap-4 p-4" data-test="mobile-menu">
		<section v-for="group in visibleGroups" :key="group.title">
			<h2 class="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">
				{{ group.title }}
			</h2>
			<div class="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
				<button
					v-for="item in group.items"
					:key="item.key"
					type="button"
					:data-item="item.key"
					class="flex min-h-[52px] w-full touch-manipulation items-center gap-3 px-4 text-start active:bg-gray-50"
					@click="emit('select', item.key)"
				>
					<MobileIcon :name="item.icon" class="h-5 w-5 flex-shrink-0 text-[#DC4C31]" />
					<span class="flex-1 text-sm font-medium">{{ item.label }}</span>
					<span
						v-if="item.badge > 0"
						data-test="badge"
						class="min-w-[20px] rounded-full bg-[#C53030] px-1.5 text-center text-xs leading-5 text-white"
					>
						{{ item.badge }}
					</span>
					<MobileIcon name="chevron-right" class="h-4 w-4 flex-shrink-0 text-gray-400" />
				</button>
			</div>
		</section>
	</div>
</template>

<script setup>
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import { computed } from "vue"

const props = defineProps({
	// [{ title, items: [{ key, label, icon, badge?, show? }] }]; `show: false` hides an item
	groups: { type: Array, default: () => [] },
})
const emit = defineEmits(["select"])

const visibleGroups = computed(() =>
	props.groups
		.map((group) => ({
			...group,
			items: group.items.filter((item) => item.show !== false),
		}))
		.filter((group) => group.items.length),
)
</script>
