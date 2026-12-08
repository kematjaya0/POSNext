<template>
	<Dialog v-model="show" :options="{ title: __('SO Siap Kirim'), size: '3xl' }">
		<template #body-content>
			<div class="flex flex-col gap-3 text-start" data-test="so-siap-kirim">
				<p class="text-xs text-gray-600">
					{{
						kepalaToko
							? __("Pesanan di cabang ini yang barangnya sudah disisihkan dan bisa dikirim. Paling lama menunggu di atas.")
							: __("Pesanan Anda yang barangnya sudah disisihkan dan bisa dikirim. Paling lama menunggu di atas.")
					}}
				</p>

				<div class="flex items-center justify-between gap-2">
					<span class="text-xs text-gray-500">
						{{ loading ? __("Memuat…") : __("{0} pesanan", [rows.length]) }}
					</span>
					<Button variant="subtle" :loading="loading" :disabled="offline" @click="load">
						{{ __("Muat ulang") }}
					</Button>
				</div>

				<p v-if="offline" class="rounded bg-amber-50 p-2 text-xs font-medium text-amber-800">
					{{ __("POS sedang offline. Daftar ini butuh internet; tunggu koneksi kembali.") }}
				</p>

				<p v-if="!loading && !rows.length" class="rounded bg-gray-50 p-3 text-sm text-gray-500">
					{{ __("Belum ada pesanan yang siap dikirim. Kabar muncul di sini begitu barangnya datang.") }}
				</p>

				<div
					v-for="r in rows"
					:key="r.kode_grup"
					class="flex flex-col gap-1.5 rounded-lg border border-gray-200 bg-white p-3"
					data-test="siap-row"
				>
					<div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
						<span class="flex min-w-0 items-center gap-2">
							<span :class="['rounded-full px-2 text-xs font-bold', badgeStatus(r.status)]">
								{{ __(r.status) }}
							</span>
							<span class="truncate text-sm font-semibold text-gray-900">
								{{ r.customer_name || r.customer }}
							</span>
							<span v-if="r.mobile_no" class="text-xs text-gray-600">{{ r.mobile_no }}</span>
						</span>
						<span class="text-xs font-medium text-gray-700">
							{{ __("Menunggu {0}", [lamaText(r.lama_hari)]) }}
						</span>
					</div>
					<div class="text-xs text-gray-500">
						<span class="font-mono">{{ r.kode_grup }}</span>
						<template v-if="r.cabang"> · {{ __("Cabang {0}", [r.cabang]) }}</template>
					</div>
					<ul class="text-xs text-gray-700">
						<li v-for="b in r.barang" :key="b.item_code + b.uom">{{ barangText(b) }}</li>
					</ul>
					<div class="flex items-center justify-end gap-2">
						<span v-if="terkunci" class="text-xs text-amber-700">{{ terkunci }}</span>
						<Button
							size="sm"
							variant="solid"
							:disabled="Boolean(terkunci)"
							data-test="siap-kirim"
							@click="emit('kirim', r.kode_grup)"
						>
							{{ __("Kirim") }}
						</Button>
					</div>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
/**
 * SO Siap Kirim: group Sales Orders whose goods are reserved
 * (nextend.penjualan_grup.siap_kirim.daftar_siap_kirim). "Kirim" opens the
 * existing delivery flow (AmbilPesananDialog) on that group.
 */
import { badgeStatus, barangText, kirimTerkunci, lamaText } from "@/utils/soSiapKirim";
import { Button, Dialog } from "frappe-ui";
import { computed, watch } from "vue";

const props = defineProps({
	modelValue: { type: Boolean, default: false },
	data: { type: Object, default: () => ({ rows: [] }) },
	loading: { type: Boolean, default: false },
	offline: { type: Boolean, default: false },
	spgMode: { type: Boolean, default: false },
});

const emit = defineEmits(["update:modelValue", "kirim", "reload"]);

const show = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});

const rows = computed(() => props.data?.rows || []);
const kepalaToko = computed(() => Boolean(props.data?.kepala_toko));
const terkunci = computed(() => kirimTerkunci({ spgMode: props.spgMode, offline: props.offline }));

const load = () => emit("reload");
watch(show, (open) => open && load());
</script>
