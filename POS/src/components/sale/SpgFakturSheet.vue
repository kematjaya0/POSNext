<template>
	<Teleport to="body">
		<BottomSheet v-model="show" test-prefix="faktur" labelledby="spg-faktur-title" panel-class="mx-auto sm:max-w-md">
			<div class="flex items-start justify-between gap-4">
				<div>
					<h2 id="spg-faktur-title" class="text-lg font-semibold text-gray-900">{{ __("Faktur pajak") }}</h2>
					<p class="text-sm text-gray-600">{{ customerLabel }}</p>
				</div>
				<button type="button" class="min-h-11 px-2 text-sm text-gray-600" @click="show = false">{{ __("Tutup") }}</button>
			</div>
			<p v-if="loading" role="status" class="mt-3 text-sm text-gray-600">{{ __("Memuat data faktur…") }}</p>
			<div v-else-if="loadError" class="mt-3 text-sm">
				<p role="alert" class="text-red-700">{{ loadError }}</p>
				<button type="button" class="min-h-11 font-medium text-[#B83A23]" @click="load">{{ __("Coba lagi") }}</button>
			</div>
			<form v-else novalidate class="mt-3 space-y-3" @submit.prevent="save">
				<p v-if="missing.length" class="text-sm text-amber-800">
					{{ __("Data yang belum lengkap bisa dilanjutkan di kasir.") }}
				</p>
				<label v-for="field in fields" :key="field.key" class="block text-sm font-medium text-gray-700">
					{{ field.label }}
					<textarea v-if="field.key === 'alamat'" v-model="form.alamat" rows="2" class="mt-1 block w-full rounded-lg border-gray-300 text-sm" />
					<input
						v-else
						v-model="form[field.key]"
						:type="field.type || 'text'"
						:inputmode="field.inputmode"
						class="mt-1 block min-h-11 w-full rounded-lg border-gray-300 text-sm"
					/>
				</label>
				<p v-if="validationError" role="alert" class="text-sm text-red-700">{{ validationError }}</p>
				<button type="submit" class="min-h-11 w-full rounded-lg bg-[#B83A23] px-4 text-sm font-semibold text-white">
					{{ __("Simpan permintaan") }}
				</button>
				<button v-if="request" type="button" class="min-h-11 w-full text-sm font-medium text-gray-600" @click="remove">
					{{ __("Hapus permintaan") }}
				</button>
			</form>
		</BottomSheet>
	</Teleport>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue";
import { call } from "@/utils/apiWrapper";
import { computed, ref, watch } from "vue";

const show = defineModel({ type: Boolean });
const props = defineProps({ customer: String, customerLabel: String, shift: String, request: Object });
const emit = defineEmits(["save"]);
const fields = [
	{ key: "npwp", label: __("NPWP / NIK"), inputmode: "numeric" },
	{ key: "nama", label: __("Nama di faktur") },
	{ key: "alamat", label: __("Alamat faktur") },
	{ key: "email", label: __("Email faktur"), type: "email" },
];

const form = ref({});
const original = ref({});
const loading = ref(false);
const loadError = ref("");
const validationError = ref("");
let requestId = 0;

const npwp = computed(() => (form.value.npwp || "").replace(/\D/g, ""));
const missing = computed(() => [
	...([14, 16].includes(npwp.value.length) ? [] : [__("NPWP/NIK")]),
	...(form.value.alamat?.trim() ? [] : [__("Alamat")]),
	...(validEmail(form.value.email) ? [] : [__("Email faktur")]),
]);

function validEmail(email) {
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email?.trim() || "");
}

async function load() {
	const id = ++requestId;
	loading.value = true;
	loadError.value = "";
	validationError.value = "";
	try {
		const data = await call("nextend.pos_order.get_faktur_customer", {
			customer: props.customer,
			pos_opening_shift: props.shift,
		});
		if (id !== requestId) return;
		original.value = data;
		form.value = { ...data, ...props.request?.changes };
	} catch (error) {
		if (id !== requestId) return;
		loadError.value = error?.messages?.[0] || error?.message || __("Data faktur gagal dimuat.");
	} finally {
		if (id === requestId) loading.value = false;
	}
}

function save() {
	const changes = {};
	for (const { key } of fields) {
		const value = (form.value[key] || "").trim();
		if (value && value !== original.value[key]) changes[key] = value;
		else form.value[key] = original.value[key] || "";
	}
	if (changes.npwp && ![14, 16].includes(npwp.value.length)) {
		validationError.value = __("NPWP/NIK harus 14 atau 16 digit.");
		return;
	}
	if (changes.email && !validEmail(changes.email)) {
		validationError.value = __("Email faktur tidak valid.");
		return;
	}
	emit("save", { customer: props.customer, kurang: missing.value, changes });
	show.value = false;
}

function remove() {
	emit("save", null);
	show.value = false;
}

watch(
	() => [show.value, props.customer],
	([open, customer]) => {
		if (open && customer) load();
		else requestId++;
	},
	{ immediate: true }
);
</script>
