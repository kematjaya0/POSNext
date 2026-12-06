<template>
	<Dialog v-model="show" :options="{ title: __('Batalkan Nota'), size: 'xl' }">
		<template #body-content>
			<div class="flex flex-col gap-3 text-start" data-test="batal-nota">
				<p v-if="loading" class="text-sm text-gray-500">{{ __("Memuat...") }}</p>
				<p v-if="error" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 whitespace-pre-line" data-test="batal-error">
					{{ error }}
				</p>
				<p v-if="notice" class="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800" data-test="batal-notice">
					{{ notice }}
				</p>

				<template v-if="info">
					<p v-if="!info.bisa && !menunggu" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" data-test="tidak-bisa">
						{{ info.alasan_tidak_bisa }}
					</p>

					<template v-if="info.nota">
						<div>
							<div class="mb-1 text-sm font-medium text-gray-900">
								{{ info.nota.length > 1 ? __("Nota yang ikut dibatalkan") : __("Nota") }}
							</div>
							<ul class="divide-y divide-gray-100 rounded-md border border-gray-200 text-sm">
								<li v-for="nota in info.nota" :key="nota.sales_invoice" class="flex items-center gap-2 px-3 py-2" data-test="baris-nota">
									<span class="font-medium text-gray-900">{{ nota.sales_invoice }}</span>
									<span class="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">{{ nota.label_company }}</span>
									<span class="flex-1 truncate text-gray-500">{{ nota.customer_name }}</span>
									<span class="text-gray-900">{{ uang(nota.grand_total) }}</span>
								</li>
							</ul>
						</div>
						<div class="rounded-md bg-gray-50 px-3 py-2 text-sm text-gray-700" data-test="ringkasan-uang">
							<div v-if="info.uang.tunai">{{ __("Uang tunai {0} dikembalikan dari laci kasir.", [uang(info.uang.tunai)]) }}</div>
							<div v-if="info.uang.non_tunai">
								{{ __("Transfer/non-tunai {0} dikembalikan oleh bagian keuangan.", [uang(info.uang.non_tunai)]) }}
							</div>
							<div v-if="info.uang.tempo">{{ __("Sisa tagihan {0} ikut dibatalkan.", [uang(info.uang.tempo)]) }}</div>
							<div v-if="!info.uang.tunai && !info.uang.non_tunai && !info.uang.tempo">{{ __("Tidak ada uang yang perlu dikembalikan.") }}</div>
						</div>
					</template>

					<div v-if="menunggu" class="flex flex-col gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" data-test="menunggu">
						{{ __("Permohonan {0} sedang menunggu keputusan Kepala Toko.", [info.permohonan.name]) }}
						<div>
							<Button variant="subtle" :loading="acting" data-test="tarik" @click="tarik">{{ __("Tarik permohonan") }}</Button>
						</div>
					</div>
					<p v-else-if="info.permohonan?.status === 'Ditolak'" class="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" data-test="ditolak">
						{{ __("Permohonan sebelumnya ditolak Kepala Toko: {0}", [info.permohonan.alasan_keputusan]) }}
					</p>

					<template v-if="info.bisa && !menunggu">
						<label class="flex flex-col gap-1 text-xs text-gray-600">
							{{ __("Alasan") }}
							<select v-model="form.alasan" class="h-9 rounded-md border border-gray-300 px-2 text-sm" :aria-label="__('Alasan')" data-test="alasan">
								<option value="" disabled>{{ __("Pilih alasan") }}</option>
								<option v-for="alasan in info.alasan_pilihan" :key="alasan" :value="alasan">{{ alasan }}</option>
							</select>
						</label>
						<label class="flex flex-col gap-1 text-xs text-gray-600">
							{{ perluKeterangan ? __("Keterangan (wajib)") : __("Keterangan (boleh dikosongkan)") }}
							<textarea
								v-model="form.keterangan"
								rows="2"
								class="rounded-md border border-gray-300 px-2 py-1 text-sm"
								:aria-label="__('Keterangan')"
								data-test="keterangan"
							/>
						</label>
						<FotoDokumentasi
							v-model="foto"
							:judul="perluFoto ? __('Foto (wajib untuk barang rusak)') : __('Foto (boleh dikosongkan)')"
							:maks="info.maks_foto"
							@error="(pesan) => (error = pesan)"
						/>
						<p v-if="kurang" class="text-xs text-orange-600" data-test="kurang">{{ kurang }}</p>
					</template>
				</template>
			</div>
		</template>
		<template #actions>
			<div class="flex justify-end gap-2">
				<Button variant="subtle" @click="show = false">{{ __("Tutup") }}</Button>
				<Button
					v-if="info?.bisa && !menunggu"
					variant="solid"
					theme="red"
					:loading="acting"
					:disabled="!!kurang"
					data-test="ajukan"
					@click="ajukan"
				>
					{{ __("Ajukan Pembatalan") }}
				</Button>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
// Kasir meminta nota (dan pasangan PT/CV-nya) dibatalkan; Kepala Toko memutuskan di Perlu Persetujuan.
import { call } from "@/utils/apiWrapper";
import { formatCurrency } from "@/utils/currency";
import { Button, Dialog } from "frappe-ui";
import { computed, reactive, ref, watch } from "vue";
import FotoDokumentasi from "./FotoDokumentasi.vue";

const METHOD = "nextend.batal_nota";
const ALASAN_LAINNYA = "Lainnya";

const props = defineProps({ modelValue: Boolean, invoice: { type: String, default: "" } });
const emit = defineEmits(["update:modelValue", "changed"]);

const show = ref(props.modelValue);
const info = ref(null);
const loading = ref(false);
const acting = ref(false);
const error = ref("");
const notice = ref("");
const foto = ref([]);
const form = reactive({ alasan: "", keterangan: "" });
// Satu ID per pengajuan: tombol ditekan dua kali tidak membuat dua permohonan.
let requestId = "";

const menunggu = computed(() => info.value?.permohonan?.status === "Baru");
const perluFoto = computed(() => form.alasan === info.value?.alasan_wajib_foto);
const perluKeterangan = computed(() => form.alasan === ALASAN_LAINNYA);
const fotoSiap = computed(() => foto.value.filter((row) => row.name));
// Tombol mati selalu disertai alasannya.
const kurang = computed(() => {
	if (!form.alasan) return __("Pilih alasan pembatalan.");
	if (perluKeterangan.value && !form.keterangan.trim()) return __("Isi keterangan untuk alasan Lainnya.");
	if (foto.value.some((row) => row.uploading)) return __("Tunggu foto selesai diunggah.");
	if (perluFoto.value && !fotoSiap.value.length) return __("Lampirkan minimal 1 foto barang yang rusak.");
	return "";
});

watch(
	() => props.modelValue,
	(value) => {
		show.value = value;
		if (value) muat();
	},
	{ immediate: true }
);
watch(show, (value) => emit("update:modelValue", value));

const uang = (value) => formatCurrency(Number.parseFloat(value || 0), "IDR");
const pesanDari = (err) => err?.messages?.join("\n") || err?.message || String(err);

async function muat() {
	if (!props.invoice) return;
	Object.assign(form, { alasan: "", keterangan: "" });
	foto.value = [];
	error.value = "";
	notice.value = "";
	info.value = null;
	requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
	loading.value = true;
	try {
		info.value = await call(`${METHOD}.rincian`, { invoice: props.invoice });
	} catch (err) {
		error.value = pesanDari(err);
	} finally {
		loading.value = false;
	}
}

async function ajukan() {
	acting.value = true;
	error.value = "";
	try {
		await call(`${METHOD}.ajukan`, {
			invoice: props.invoice,
			alasan: form.alasan,
			keterangan: form.keterangan.trim(),
			foto: JSON.stringify(fotoSiap.value.map((row) => row.name)),
			client_request_id: requestId,
		});
		emit("changed");
		await muat();
		notice.value = __("Permohonan dikirim ke Kepala Toko. Nota baru dibatalkan setelah disetujui.");
	} catch (err) {
		error.value = pesanDari(err);
	} finally {
		acting.value = false;
	}
}

async function tarik() {
	acting.value = true;
	error.value = "";
	try {
		await call(`${METHOD}.tarik`, { name: info.value.permohonan.name });
		emit("changed");
		await muat();
		notice.value = __("Permohonan ditarik.");
	} catch (err) {
		error.value = pesanDari(err);
	} finally {
		acting.value = false;
	}
}
</script>
