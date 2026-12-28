<template>
	<div
		:class="mobile ? 'flex flex-col gap-3' : 'overflow-hidden rounded-lg border border-gray-200'"
		data-test="daftar-tuang"
	>
		<div
			v-if="loading && !items.length"
			class="px-4 py-8 text-center text-sm text-gray-500"
			:class="{ 'rounded-2xl border border-[#ECEEF1] bg-white': mobile }"
		>
			{{ __("Memuat...") }}
		</div>
		<div
			v-else-if="!items.length"
			class="px-4 py-8 text-center text-sm text-gray-500"
			:class="{ 'rounded-2xl border border-[#ECEEF1] bg-white text-[#5F6B78]': mobile }"
			data-test="kosong"
		>
			{{ kosong }}
		</div>
		<!-- Kartu bertumpuk: di HP tombol aksi pindah ke bawah, tidak terpotong seperti tabel. -->
		<ul v-else :class="mobile ? 'flex flex-col gap-3' : 'divide-y divide-gray-100'">
			<li
				v-for="doc in items"
				:key="doc.name"
				:class="mobile ? 'rounded-2xl border border-[#ECEEF1] bg-white p-4 text-[#36414C]' : 'px-3 py-3'"
				:data-test="`tuang-${doc.name}`"
			>
				<!-- HP: satu kolom - judul + status, daftar tinta, keterangan, bukti + nomor -->
				<template v-if="mobile">
					<div class="flex items-start justify-between gap-3">
						<div class="min-w-0">
							<div class="text-base font-semibold">
								{{ doc.brand }}
								<span v-if="showCabang" class="ms-1 text-sm font-normal text-[#5F6B78]">
									· {{ doc.cabang }}
								</span>
							</div>
							<div class="mt-0.5 text-[13px] text-[#5F6B78]">
								{{ waktu(doc) }} · {{ doc.diajukan_oleh }}
							</div>
						</div>
						<span
							class="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold"
							:class="STATUS_TAMPIL[doc.status]?.kelas"
							data-test="status"
						>
							{{ __(STATUS_TAMPIL[doc.status]?.label || doc.status) }}
						</span>
					</div>
					<dl class="mt-3 divide-y divide-[#ECEEF1] border-y border-[#ECEEF1]" data-test="tinta">
						<div
							v-for="row in doc.tinta"
							:key="row.item_code"
							class="flex items-baseline justify-between gap-3 py-2 text-sm"
						>
							<dt class="min-w-0">{{ shortName(row.item_name, doc.brand) }}</dt>
							<dd class="shrink-0 font-semibold tabular-nums">{{ row.qty_kemasan }} {{ row.uom }}</dd>
						</div>
					</dl>
					<div class="mt-3 flex flex-col gap-0.5 text-[13px] text-[#5F6B78]">
						<div v-if="doc.warehouse" data-test="gudang">
							{{ __("Dari {0}", [doc.gudang || doc.warehouse]) }}
						</div>
						<div v-if="doc.diputuskan_oleh && doc.status !== 'Baru'">
							{{
								doc.status === "Disetujui"
									? __("Disetujui {0}", [doc.diputuskan_oleh])
									: __("Dibatalkan {0}", [doc.diputuskan_oleh])
							}}
						</div>
						<div v-if="doc.alasan_batal">{{ __("Alasan: {0}", [doc.alasan_batal]) }}</div>
					</div>
					<VideoDaftar class="mt-3" :video="doc.video" />
					<div class="mt-3 flex items-end justify-between gap-3">
						<div class="min-w-0 flex-1"><FotoDaftar :foto="doc.foto" /></div>
						<span class="shrink-0 text-xs tabular-nums text-[#5F6B78]">{{ doc.name }}</span>
					</div>
				</template>

				<div v-else class="flex flex-wrap items-start gap-x-4 gap-y-2">
					<div class="min-w-[8rem]">
						<div class="font-semibold text-gray-900">
							{{ doc.brand }}
							<span v-if="showCabang" class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">
								{{ doc.cabang }}
							</span>
						</div>
						<div class="text-xs text-gray-500">{{ waktu(doc) }} · {{ doc.diajukan_oleh }}</div>
						<div class="text-xs text-gray-500">{{ doc.name }}</div>
						<div v-if="doc.warehouse" class="text-xs text-gray-500" data-test="gudang">
							{{ __("Dari {0}", [doc.gudang || doc.warehouse]) }}
						</div>
						<div v-if="doc.diputuskan_oleh && doc.status !== 'Baru'" class="text-xs text-gray-500">
							{{
								doc.status === "Disetujui"
									? __("Disetujui {0}", [doc.diputuskan_oleh])
									: __("Dibatalkan {0}", [doc.diputuskan_oleh])
							}}
						</div>
					</div>
					<div class="flex flex-1 flex-wrap gap-1.5">
						<span
							v-for="row in doc.tinta"
							:key="row.item_code"
							class="rounded-md bg-gray-100 px-2 py-1 text-sm text-gray-800"
						>
							{{ shortName(row.item_name, doc.brand) }}
							<span class="font-semibold">{{ row.qty_kemasan }} {{ row.uom }}</span>
						</span>
						<VideoDaftar :video="doc.video" />
						<FotoDaftar :foto="doc.foto" />
					</div>
					<div
						v-if="batal.name !== doc.name && (doc.bisa_setujui || doc.bisa_batal)"
						class="flex w-full justify-end gap-2 sm:w-auto"
					>
						<Button
							v-if="doc.bisa_batal"
							variant="subtle"
							data-test="batalkan"
							@click="Object.assign(batal, { name: doc.name, alasan: '' })"
						>
							{{ __("Batalkan") }}
						</Button>
						<Button
							v-if="doc.bisa_setujui"
							variant="solid"
							theme="blue"
							:loading="acting === doc.name"
							data-test="setujui"
							@click="setujui(doc)"
						>
							{{ __("Setujui") }}
						</Button>
					</div>
				</div>
				<div v-if="doc.alasan_batal && !mobile" class="mt-1 text-xs text-gray-500">
					{{ __("Alasan: {0}", [doc.alasan_batal]) }}
				</div>

				<!-- HP: tombol aksi selebar kartu -->
				<div
					v-if="mobile && batal.name !== doc.name && (doc.bisa_setujui || doc.bisa_batal)"
					class="mt-3 flex gap-2"
				>
					<button
						v-if="doc.bisa_batal"
						type="button"
						class="min-h-[44px] flex-1 rounded-xl border border-[#D9DDE3] bg-white text-sm font-semibold text-[#36414C] active:bg-gray-100"
						data-test="batalkan"
						@click="Object.assign(batal, { name: doc.name, alasan: '' })"
					>
						{{ __("Batalkan") }}
					</button>
					<button
						v-if="doc.bisa_setujui"
						type="button"
						class="min-h-[44px] flex-1 rounded-xl bg-[#DC4C31] text-sm font-semibold text-white active:bg-[#B83A23] disabled:opacity-60"
						:disabled="acting === doc.name"
						data-test="setujui"
						@click="setujui(doc)"
					>
						{{ __("Setujui") }}
					</button>
				</div>
				<div
					v-if="batal.name === doc.name"
					class="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-red-50 p-2"
					:class="{ 'rounded-xl bg-[#FBEDEA] p-3': mobile }"
					data-test="form-batal"
				>
					<input
						v-model="batal.alasan"
						class="h-9 min-w-0 flex-1 basis-full rounded-md border border-gray-300 px-2 text-sm sm:basis-auto"
						:class="{ 'h-11 rounded-xl text-base': mobile }"
						:placeholder="doc.perlu_alasan ? __('Alasan pembatalan (wajib)') : __('Alasan (boleh dikosongkan)')"
						:aria-label="__('Alasan')"
						data-test="alasan"
					/>
					<div class="flex w-full justify-end gap-2 sm:w-auto">
						<Button variant="subtle" @click="batal.name = ''">{{ __("Tidak jadi") }}</Button>
						<Button
							variant="solid"
							theme="red"
							:loading="acting === doc.name"
							:disabled="doc.perlu_alasan && !batal.alasan.trim()"
							data-test="konfirmasi-batal"
							@click="konfirmasiBatal(doc)"
						>
							{{ doc.status === "Disetujui" ? __("Batalkan & kembalikan stok") : __("Batalkan permohonan") }}
						</Button>
					</div>
				</div>
			</li>
		</ul>
	</div>
</template>

<script setup>
import {
	pesanDari,
	tuangBatalPesan,
	tuangBatalkan,
	tuangSetujui,
	tuangSetujuiPesan,
} from "@/composables/approvalActions";
import { Button } from "frappe-ui";
import { reactive, ref } from "vue";
import { formatJam } from "@/utils/formatJam";
import FotoDaftar from "./FotoDaftar.vue";
import VideoDaftar from "./VideoDaftar.vue";

defineProps({
	items: { type: Array, default: () => [] },
	loading: Boolean,
	kosong: { type: String, default: "" },
	showCabang: Boolean,
	// Halaman HP (components/mobile/tinta): kartu satu kolom dengan status.
	mobile: Boolean,
});

const STATUS_TAMPIL = {
	Baru: { label: "Menunggu Auditor", kelas: "bg-[#FFF4DB] text-[#7A5200]" },
	Disetujui: { label: "Disetujui", kelas: "bg-[#E3F4E8] text-[#1F6B3A]" },
	Batal: { label: "Dibatalkan", kelas: "bg-[#FBE4E0] text-[#8F2C1A]" },
};
// done: { message } setelah keputusan berhasil; error: pesan dari server.
const emit = defineEmits(["done", "error"]);

const acting = ref("");
const batal = reactive({ name: "", alasan: "" });

function waktu(doc) {
	const tanggal = new Date(`${doc.posting_date}T00:00:00`).toLocaleDateString("id-ID", {
		day: "numeric",
		month: "short",
	});
	return `${tanggal}, ${formatJam(doc.posting_time)}`;
}

// "TINTA PROPAN  BLUE" -> "BLUE": nama brand sudah tampil di kolom pertama.
function shortName(name, brandName) {
	const words = String(name || "").split(/\s+/).filter(Boolean);
	const skip = new Set(["TINTA", String(brandName || "").toUpperCase()]);
	const rest = words.filter((word) => !skip.has(word.toUpperCase()));
	return rest.length ? rest.join(" ") : name;
}

async function aksi(doc, action, message) {
	acting.value = doc.name;
	try {
		await action();
		batal.name = "";
		emit("done", { message });
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}

function setujui(doc) {
	return aksi(doc, () => tuangSetujui(doc.name), tuangSetujuiPesan(doc));
}

function konfirmasiBatal(doc) {
	return aksi(doc, () => tuangBatalkan(doc.name, batal.alasan.trim()), tuangBatalPesan(doc));
}
</script>
