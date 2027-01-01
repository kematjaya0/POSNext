<template>
	<component
		:is="asPage ? PageFrame : Dialog"
		v-model="show"
		:options="asPage ? { size: '4xl' } : { title: __('Perlu Persetujuan'), size: '4xl' }"
	>
		<template #body-content>
			<ApprovalsPage
				v-if="asPage"
				v-model:active="jenis"
				:jenis-list="ringkasan.jenis"
				:items="items"
				:loading="loading"
				:error="error"
				@refresh="muat"
				@done="selesai"
			/>
			<div v-else class="flex flex-col gap-3 text-start" data-test="kotak-persetujuan">
				<div class="flex flex-wrap items-center gap-2">
					<div class="inline-flex rounded-lg bg-gray-100 p-1" role="tablist">
						<button
							v-for="row in ringkasan.jenis"
							:key="row.key"
							type="button"
							role="tab"
							:aria-selected="jenis === row.key"
							:data-test="`jenis-${row.key}`"
							class="flex h-8 items-center gap-2 rounded-md px-3 text-sm"
							:class="jenis === row.key ? 'bg-white font-semibold text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'"
							@click="jenis = row.key"
						>
							{{ row.label }}
							<span
								class="min-w-[1.25rem] rounded-full px-1.5 text-xs leading-5"
								:class="row.jumlah ? 'bg-red-500 text-white' : 'bg-gray-200 text-gray-500'"
							>
								{{ row.jumlah }}
							</span>
						</button>
					</div>
					<div class="flex-1" />
					<Button variant="subtle" :loading="loading" @click="muat">
						<template #prefix><FeatherIcon name="refresh-cw" class="h-4 w-4" /></template>
						{{ __("Segarkan") }}
					</Button>
				</div>

				<p v-if="error" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 whitespace-pre-line" data-test="kotak-error">
					{{ error }}
				</p>
				<p v-if="notice" class="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800" data-test="kotak-notice">
					{{ notice }}
				</p>

				<div v-if="asPage && loading && !items.length" class="flex flex-col gap-3" data-test="setujui-skeleton" aria-hidden="true">
					<div v-for="n in 3" :key="n" class="rounded-xl border border-gray-200 bg-white p-3">
						<SkeletonBlock height="16px" width="60%" />
						<SkeletonBlock class="mt-2" height="12px" width="85%" />
						<div class="mt-3 flex gap-2">
							<SkeletonBlock height="40px" radius="8px" />
							<SkeletonBlock height="40px" radius="8px" />
						</div>
					</div>
				</div>
				<TuangTintaDaftar
					v-else-if="jenis === 'tuang_tinta'"
					:items="items"
					:loading="loading"
					:kosong="__('Tidak ada permohonan tuang yang menunggu persetujuan Anda.')"
					show-cabang
					@done="selesai"
					@error="(pesan) => (error = pesan)"
				/>
				<ApprovalPenjualanDaftar
					v-else-if="jenis === 'approval_penjualan'"
					:items="items"
					:loading="loading"
					@done="selesai"
					@error="(pesan) => (error = pesan)"
				/>
				<BatalNotaDaftar
					v-else-if="jenis === 'batal_nota'"
					:items="items"
					:loading="loading"
					@done="selesai"
					@error="(pesan) => (error = pesan)"
				/>
				<DanaBatalDaftar
					v-else-if="jenis === 'dana_batal'"
					:items="items"
					:loading="loading"
					@done="selesai"
					@error="(pesan) => (error = pesan)"
				/>
				<TutupSoDaftar
					v-else-if="jenis === 'tutup_so'"
					:items="items"
					:loading="loading"
					@done="selesai"
					@error="(pesan) => (error = pesan)"
				/>
				<TutupShiftDaftar
					v-else-if="jenis === 'tutup_shift'"
					:items="items"
					:loading="loading"
					@done="selesai"
					@error="(pesan) => (error = pesan)"
				/>
				<ShiftOtomatisDaftar
					v-else-if="jenis === 'shift_otomatis'"
					:items="items"
					:loading="loading"
					@done="selesai"
					@error="(pesan) => (error = pesan)"
				/>
				<ReferensiDobelDaftar
					v-else-if="jenis === 'referensi_dobel'"
					:items="items"
					:loading="loading"
					@done="selesai"
					@error="(pesan) => (error = pesan)"
				/>
				<OpnameKanisterDaftar
					v-else-if="jenis === 'opname_kanister'"
					:items="items"
					:loading="loading"
					@done="selesai"
					@error="(pesan) => (error = pesan)"
				/>
			</div>
		</template>
	</component>
</template>

<script setup>
import ApprovalsPage from "@/components/mobile/approvals/ApprovalsPage.vue";
import PageFrame from "@/components/mobile/PageFrame.vue";
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue";
import { haptic } from "@/composables/useHaptics";
import { useToast } from "@/composables/useToast";
import { useTopProgress } from "@/composables/useTopProgress";
import { call } from "@/utils/apiWrapper";
import { Button, Dialog, FeatherIcon } from "frappe-ui";
import { ref, watch } from "vue";
import ApprovalPenjualanDaftar from "./ApprovalPenjualanDaftar.vue";
import BatalNotaDaftar from "./BatalNotaDaftar.vue";
import DanaBatalDaftar from "./DanaBatalDaftar.vue";
import ShiftOtomatisDaftar from "./ShiftOtomatisDaftar.vue";
import OpnameKanisterDaftar from "./OpnameKanisterDaftar.vue";
import ReferensiDobelDaftar from "./ReferensiDobelDaftar.vue";
import TuangTintaDaftar from "./TuangTintaDaftar.vue";
import TutupShiftDaftar from "./TutupShiftDaftar.vue";
import TutupSoDaftar from "./TutupSoDaftar.vue";

const METHOD = "nextend.persetujuan";

const props = defineProps({
	modelValue: Boolean,
	// Ringkasan dari POSSale (angka menu/banner); dialog memuat ulang sendiri saat dibuka.
	initial: { type: Object, default: () => ({ total: 0, jenis: [] }) },
	// Phone layout: render the content as a page instead of a Dialog
	asPage: { type: Boolean, default: false },
	// Phone: buka langsung di jenis ini (key jenis, mis. "batal_nota") bila masih ada antrean.
	initialJenis: { type: String, default: "" },
});
const emit = defineEmits(["update:modelValue", "changed"]);

const show = ref(props.modelValue);
const ringkasan = ref(props.initial);
const jenis = ref("");
const items = ref([]);
const itemsJenis = ref("");
const loading = ref(false);
const error = ref("");
const notice = ref("");
const progress = useTopProgress();
const { showSuccess } = useToast();

watch(
	() => props.modelValue,
	(value) => {
		show.value = value;
		if (value) {
			notice.value = "";
			muat();
		}
	},
	{ immediate: true }
);
watch(show, (value) => emit("update:modelValue", value));
watch(jenis, () => muatDaftar());
watch(
	() => props.initialJenis,
	(key) => {
		if (props.asPage && ringkasan.value.jenis.some((row) => row.key === key && row.jumlah)) jenis.value = key;
	}
);

function pesanDari(err) {
	return err?.messages?.join("\n") || err?.message || String(err);
}

async function muat() {
	loading.value = true;
	error.value = "";
	progress.start();
	try {
		ringkasan.value = (await call(`${METHOD}.ringkasan`)) || ringkasan.value;
		emit("changed", ringkasan.value);
		const daftarJenis = ringkasan.value.jenis;
		// Phone: hanya jenis yang masih punya antrean yang bisa aktif (yang 0 tidak tampil).
		const bisa = (key) => daftarJenis.some((row) => row.key === key && (!props.asPage || row.jumlah));
		const pertama = daftarJenis.find((row) => row.jumlah) || (props.asPage ? null : daftarJenis[0]);
		const dipilih = [jenis.value, props.asPage ? props.initialJenis : ""].find((key) => key && bisa(key));
		const baru = dipilih || pertama?.key || "";
		if (baru !== jenis.value) {
			jenis.value = baru;
		} else {
			await muatDaftar();
		}
	} catch (err) {
		error.value = pesanDari(err);
	} finally {
		loading.value = false;
		progress.done();
	}
}

async function muatDaftar() {
	if (!jenis.value) {
		items.value = [];
		itemsJenis.value = "";
		return;
	}
	// Baris jenis lain punya bentuk berbeda; jangan dirender di daftar jenis ini.
	if (itemsJenis.value !== jenis.value) items.value = [];
	loading.value = true;
	try {
		items.value = (await call(`${METHOD}.daftar`, { jenis: jenis.value })) || [];
		itemsJenis.value = jenis.value;
	} catch (err) {
		error.value = pesanDari(err);
	} finally {
		loading.value = false;
	}
}

async function selesai({ message }) {
	haptic(15);
	error.value = "";
	// Phone: the decision is confirmed by a snackbar and the card leaving the list.
	if (props.asPage) showSuccess(message);
	else notice.value = message;
	await muat();
}

defineExpose({ muat });
</script>
