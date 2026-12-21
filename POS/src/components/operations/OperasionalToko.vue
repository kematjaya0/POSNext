<template>
	<Teleport to="body">
		<section v-show="modelValue && !locked" ref="panel" class="ops-screen" role="dialog" aria-modal="true" aria-labelledby="ops-title" :style="viewport" @keydown="trapFocus">
			<header class="ops-header">
				<button type="button" class="ops-button ops-back" data-test="back-pos" :disabled="busy" :aria-label="__('Kembali ke POS')" @click="close">
					<svg class="ops-back-icon" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6" /></svg>
					<span class="ops-back-text">← {{ __("Kembali ke POS") }}</span>
				</button>
				<strong id="ops-title">{{ __("Operasional") }}</strong>
			</header>
			<div v-if="offline" class="ops-notice" role="status">{{ __("Anda sedang offline. Isian tetap tersedia; sambungkan internet untuk mengirim.") }}</div>
			<nav class="ops-tabs" aria-label="Jenis operasional">
				<button v-if="context.capabilities.requests" type="button" class="ops-button" :aria-pressed="tab === 'requests'" :disabled="busy" data-test="tab-requests" @click="tab = 'requests'">{{ __("Permintaan Barang") }}</button>
				<button v-if="context.capabilities.check_receipts" type="button" class="ops-button" :aria-pressed="tab === 'receiving'" :disabled="busy" data-test="tab-receiving" @click="tab = 'receiving'">{{ __("Cek Barang Datang") }}</button>
				<button v-if="context.capabilities.supplier_return_requests" type="button" class="ops-button" :aria-pressed="tab === 'supplierReturns'" :disabled="busy" data-test="tab-supplier-returns" @click="tab = 'supplierReturns'">{{ __("Retur Supplier") }}</button>
			</nav>
			<RequestPanel v-if="context.capabilities.requests" :active="modelValue && !locked && tab === 'requests'" :context="context" :offline="offline" :default-warehouse="defaultWarehouse" @busy="busy = $event" />
			<ReceivingPanel v-if="context.capabilities.check_receipts" :active="modelValue && !locked && tab === 'receiving'" :context="context" :offline="offline" @busy="busy = $event" />
			<SupplierReturnPanel v-if="context.capabilities.supplier_return_requests" :active="modelValue && !locked && tab === 'supplierReturns'" :context="context" :offline="offline" :default-warehouse="defaultWarehouse" @busy="busy = $event" />
		</section>
	</Teleport>
</template>

<script setup>
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import RequestPanel from "./RequestPanel.vue";
import ReceivingPanel from "./ReceivingPanel.vue";
import SupplierReturnPanel from "./SupplierReturnPanel.vue";
import "./operations.css";

const props = defineProps({ modelValue: Boolean, context: { type: Object, required: true }, offline: Boolean, locked: Boolean, defaultWarehouse: String, initialTab: { type: String, default: "" } });
const emit = defineEmits(["update:modelValue"]);
const tab = ref(props.context.capabilities.requests ? "requests" : props.context.capabilities.check_receipts ? "receiving" : "supplierReturns");
function selectInitialTab() {
	const capability = { requests: "requests", receiving: "check_receipts", supplierReturns: "supplier_return_requests" }[props.initialTab];
	if (capability && props.context.capabilities[capability] && !busy.value) tab.value = props.initialTab;
}
const busy = ref(false), panel = ref(null), viewport = ref({});
let previousFocus;
function close() { if (!busy.value) emit("update:modelValue", false); }
function fit() {
	const view = window.visualViewport;
	viewport.value = { height: `${view?.height || window.innerHeight}px`, top: `${view?.offsetTop || 0}px` };
}
function trapFocus(event) {
	if (event.target.closest("dialog")) return;
	if (event.key === "Escape") { event.preventDefault(); close(); return; }
	if (event.key !== "Tab") return;
	const nodes = [...panel.value.querySelectorAll("button,input,select,textarea,a[href],[tabindex='0']")].filter((el) => !el.disabled && el.getClientRects().length);
	if (!nodes.length) return;
	const first = nodes[0], last = nodes.at(-1);
	if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
	else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
watch(() => props.modelValue, async (open) => {
	if (open) { selectInitialTab(); previousFocus = document.activeElement; fit(); await nextTick(); panel.value?.querySelector("button")?.focus(); }
	else if (previousFocus?.isConnected) previousFocus.focus();
}, { immediate: true });
onMounted(() => {
	fit(); window.visualViewport?.addEventListener("resize", fit); window.visualViewport?.addEventListener("scroll", fit); window.addEventListener("resize", fit);
});
onUnmounted(() => {
	window.visualViewport?.removeEventListener("resize", fit); window.visualViewport?.removeEventListener("scroll", fit); window.removeEventListener("resize", fit);
});
</script>
