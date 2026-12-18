<template>
	<svg
		class="h-5 w-5 shrink-0"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
		data-test="method-icon"
	>
		<template v-if="kind === 'cash'">
			<rect x="2" y="6" width="20" height="12" rx="2" />
			<circle cx="12" cy="12" r="2.5" />
			<path d="M6 12h.01M18 12h.01" />
		</template>
		<template v-else-if="kind === 'card'">
			<rect x="2" y="5" width="20" height="14" rx="2" />
			<path d="M2 10h20" />
		</template>
		<template v-else-if="kind === 'bank'">
			<path d="M3 21h18M5 21V10m4 11V10m6 11V10m4 11V10M2 10l10-6 10 6" />
		</template>
		<template v-else-if="kind === 'phone'">
			<rect x="7" y="2" width="10" height="20" rx="2" />
			<path d="M11 18h2" />
		</template>
		<template v-else-if="kind === 'wallet'">
			<path d="M20 7V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2" />
			<path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
		</template>
		<template v-else-if="kind === 'gift'">
			<rect x="3" y="8" width="18" height="4" rx="1" />
			<path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" />
		</template>
		<template v-else-if="kind === 'receipt'">
			<path d="M4 2v20l3-2 2 2 3-2 3 2 2-2 3 2V2l-3 2-2-2-3 2-3-2-2 2-3-2z" />
			<path d="M8 8h8M8 12h8" />
		</template>
		<template v-else>
			<circle cx="12" cy="12" r="9" />
			<path d="M12 7v10M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4" />
		</template>
	</svg>
</template>

<script setup>
import { computed } from "vue";

// Method types as ERPNext names them (Mode of Payment.type), plus "gift" / "receipt"
// for the wallet and pay-on-account chips.
const KINDS = {
	Cash: "cash",
	Card: "card",
	"Credit Card": "card",
	"Debit Card": "card",
	Bank: "bank",
	Phone: "phone",
	"Mobile Money": "phone",
	Wallet: "wallet",
	"Gift Card": "gift",
	Check: "receipt",
	Credit: "wallet",
	gift: "gift",
	receipt: "receipt",
};
const props = defineProps({ type: String });
const kind = computed(() => KINDS[props.type] || "other");
</script>
